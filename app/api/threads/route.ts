import {after} from "next/server";
import {worldContext} from "@/lib/shared-world-store";
import {groupAudience} from "@/lib/shared-world";
import {recentCharacterOutreach} from "@/lib/social-outreach";
import {memoriesFromExplicitFact,memoriesFromTurn,recallCharacter,recordCharacterMemories,type MemoryCharacter} from "@/lib/character-memory";
import {lifeWindow} from "@/lib/life-schedule";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {generateText,selections} from "@/lib/model-router";
import {requireOwner} from "@/lib/owner-auth";
import {isSocialThread,parseSocialReply,pickSocialSpeaker,socialReplyContext,type SocialThread,type SocialTurn} from "@/lib/social-threads";

export const maxDuration = 60;

const table = "erika_social_turns";
const headers = {"Cache-Control":"private, no-store"};
const budgetedRoute = {provider:"openai", model:"gpt-4o-mini"} as const;

async function recentTurns(thread:SocialThread) {
  const result = await companionDb<SocialTurn[]>(table+"?thread=eq."+thread+"&select=*&order=created_at.desc,id.desc&limit=30");
  return result.reverse();
}

export async function GET(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const thread = new URL(request.url).searchParams.get("thread");
  if (!isSocialThread(thread)) return Response.json({error:"Choose a conversation."},{status:400,headers});
  try {
    const [turns,outreach] = await Promise.all([recentTurns(thread),thread==="group" ? [] : recentCharacterOutreach(thread)]);
    return Response.json({turns,outreach},{headers});
  } catch {
    return Response.json({error:"Conversation unavailable."},{status:503,headers});
  }
}

export async function POST(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const input = await request.json().catch(()=>null);
  const {thread,id} = input ?? {};
  const message = typeof input?.message === "string" ? input.message.trim() : "";
  if (!isSocialThread(thread) || typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
      !message || message.length>1600) return Response.json({error:"Invalid message."},{status:400,headers});
  const rowPath = table+"?id=eq."+id+"&thread=eq."+thread;
  try {
    const history = await recentTurns(thread);
    const speaker = pickSocialSpeaker(thread,message,[...history].reverse().find(row=>row.status==="done")?.speaker);
    const [claimed] = await companionDb<SocialTurn[]>(table+"?on_conflict=id",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
      body:JSON.stringify({id,thread,speaker,message}),
    });
    if (!claimed) {
      const [existing] = await companionDb<SocialTurn[]>(rowPath+"&select=*");
      if (!existing || existing.message!==message) return Response.json({error:"Message ID is already in use."},{status:409,headers});
      if (existing.status==="done") await recordCharacterMemories(memoriesFromTurn(existing)).catch(()=>undefined);
      return Response.json(existing,{status:existing.status==="pending" ? 202 : 200,headers});
    }
    after(async () => {
      try {
        const selected = (await selections()).direct;
        if (selected.provider !== budgetedRoute.provider || selected.model !== budgetedRoute.model) throw Error("Unbudgeted model");
        if (!await companionRpc<boolean>("erika_reserve_budget",{event_id:"social-thread:"+id,amount:1})) {
          throw Error("Staging allowance exhausted");
        }
        const remembered = await recallCharacter(speaker.toLowerCase() as MemoryCharacter,message,thread==="group").catch(()=>[]);
        const outreach = thread==="group" ? [] : await recentCharacterOutreach(thread).catch(()=>[]);
        const world = await worldContext(thread==="group" ? groupAudience : ["alex",thread]).catch(()=>[]);
        const context = socialReplyContext(thread,speaker,history,message,lifeWindow(new Date()).day,remembered,outreach.slice(0,3),world);
        const started = Date.now();
        const {reply,memory} = parseSocialReply(await generateText("direct",context,260,22000,budgetedRoute),message);
        const engaged = history.some(turn => turn.speaker===speaker && turn.status==="done" &&
          started-Date.parse(turn.created_at)<90_000);
        const pace = {Erika:850,Bella:550,Mia:350}[speaker];
        const minimum = (engaged ? 450 : pace+Math.random()*1800) + Math.min(3600,reply.length*26);
        const remaining = minimum-(Date.now()-started);
        if (remaining>0) await new Promise(resolve=>setTimeout(resolve,remaining));
        const [saved] = await companionDb<SocialTurn[]>(rowPath+"&status=eq.pending",{
          method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({reply,status:"done"}),
        });
        if (!saved) throw Error("Turn claim expired");
        await recordCharacterMemories([...memoriesFromTurn(saved),...(memory ? memoriesFromExplicitFact(saved,memory) : [])]).catch(()=>undefined);

      } catch {
        await companionDb(rowPath+"&status=eq.pending",{method:"PATCH",body:JSON.stringify({status:"failed"})});

      }
    });
    return Response.json(claimed,{status:202,headers});
  } catch {
    return Response.json({error:"Conversation unavailable."},{status:503,headers});
  }
}
