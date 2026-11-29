import {recentRequestedPhotos} from "@/lib/requested-photos";
import {after} from "next/server";
import {inboxRows} from "@/lib/inbox";
import {recentCharacterOutreach} from "@/lib/social-outreach";
import {companionDb} from "@/lib/companion-storage";
import {requireOwner} from "@/lib/owner-auth";
import {isSocialThread,pickSocialSpeaker,type SocialTurn} from "@/lib/social-threads";
import {socialReplyDelay} from "@/lib/reply-timing";
import {recentSocialTurns,resolveSocialReply,socialTurnTable as table} from "@/lib/social-reply-worker";

export const maxDuration = 60;
const headers = {"Cache-Control":"private, no-store"};

export async function GET(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const thread = new URL(request.url).searchParams.get("thread");
  if (!isSocialThread(thread)) return Response.json({error:"Choose a conversation."},{status:400,headers});
  try {
    const [inbox] = await inboxRows(thread).catch(()=>[]);
    const [turns,outreach,photos] = await Promise.all([
      recentSocialTurns(thread),thread==="group" ? [] : recentCharacterOutreach(thread),
      thread==="group" ? [] : recentRequestedPhotos(thread).catch(()=>[]),
    ]);
    return Response.json({turns,outreach,inbox,photos},{headers});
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
    const history = await recentSocialTurns(thread);
    const now=new Date();
    const previous=[...history].reverse().find(row=>row.status==="done");
    const speaker=pickSocialSpeaker(thread,message,previous?.speaker);
    const engaged=previous?.speaker===speaker && now.getTime()-Date.parse(previous.reply_working_at ?? previous.created_at)<90000;
    const delay=socialReplyDelay(speaker,message,now,engaged);
    const reply_due_at=new Date(now.getTime()+delay).toISOString();
    const [claimed] = await companionDb<SocialTurn[]>(table+"?on_conflict=id",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
      body:JSON.stringify({id,thread,speaker,message,reply_due_at}),
    });
    if (!claimed) {
      const [existing] = await companionDb<SocialTurn[]>(rowPath+"&select=*");
      if (!existing || existing.message!==message) return Response.json({error:"Message ID is already in use."},{status:409,headers});
      return Response.json(existing,{status:existing.status==="pending" ? 202 : 200,headers});
    }
    if (delay<=15000) after(async ()=>{
      const wait=Date.parse(reply_due_at)-Date.now();
      if (wait>0) await new Promise(resolve=>setTimeout(resolve,wait+20));
      await resolveSocialReply(claimed).catch(()=>undefined);
    });
    return Response.json(claimed,{status:202,headers});
  } catch {
    return Response.json({error:"Conversation unavailable."},{status:503,headers});
  }
}
