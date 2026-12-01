import {requeueUnstartedSocialReply} from "@/lib/social-reply-retry";
import {pageSocialThread,socialThreadBoundary} from "@/lib/social-thread-page";
import {worldId} from "@/lib/shared-world-store";
import {recentRequestedPhotos} from "@/lib/requested-photos";
import {after} from "next/server";
import {inboxRows} from "@/lib/inbox";
import {recentCharacterOutreach} from "@/lib/social-outreach";
import {companionDb} from "@/lib/companion-storage";
import {requireOwner} from "@/lib/owner-auth";
import {isSocialThread,pickSocialSpeaker,secondGroupSpeaker,type SocialTurn} from "@/lib/social-threads";
import {socialAvailability,socialReplyDelay} from "@/lib/reply-timing";
import {recentSocialTurns,resolveSocialReply,socialTurnTable as table} from "@/lib/social-reply-worker";

export const maxDuration = 60;
const headers = {"Cache-Control":"private, no-store"};

export async function GET(request:Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const params=new URL(request.url).searchParams;
  const thread=params.get("thread");
  if (!isSocialThread(thread)) return Response.json({error:"Choose a conversation."},{status:400,headers});
  const before=params.get("before");
  const boundary=before===null ? undefined : socialThreadBoundary(before);
  if (before!==null && boundary===undefined) return Response.json({error:"Invalid conversation cursor."},{status:400,headers});
  try {
    if (boundary) return Response.json(await pageSocialThread(thread,boundary),{headers});
    const [[inbox],page,outreach,photos] = await Promise.all([
      inboxRows(thread).catch(()=>[]),
      pageSocialThread(thread),thread==="group" ? [] : recentCharacterOutreach(thread),
      thread==="group" ? [] : recentRequestedPhotos(thread).catch(()=>[]),
    ]);
    return Response.json({...page,outreach,inbox,photos},{headers});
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
    const engaged=(person:"Erika"|"Bella"|"Mia")=>history.some(row=>row.speaker===person && row.status==="done" &&
      now.getTime()-Date.parse(row.reply_working_at ?? row.created_at)<90000);
    const available=(["Erika","Bella","Mia"] as const).filter(person=>{
      const {overnight,working}=socialAvailability(person,now);
      return !overnight && (engaged(person) || !working);
    });
    const speaker=pickSocialSpeaker(thread,message,previous?.speaker,available);
    const second=thread==="group" ? secondGroupSpeaker(message,speaker,Math.random,available) : undefined;
    const extraId=second ? await worldId("group-reply:"+id) : null;
    const planned=[speaker,...(second ? [second] : [])].map((person,index)=>{
      const delay=socialReplyDelay(person,message,now,engaged(person))+(index ? 2500 : 0);
      return {id:index===0 ? id : extraId,thread,speaker:person,message,
        initiated_by_character:index!==0,reply_due_at:new Date(now.getTime()+delay).toISOString()};
    });
    // First writer decides the bounded participant set for this client request.
    const [claimed] = await companionDb<SocialTurn[]>(table+"?on_conflict=id",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
      body:JSON.stringify(planned[0]),
    });
    if (!claimed) {
      const [existing] = await companionDb<SocialTurn[]>(rowPath+"&select=*");
      if (!existing || existing.message!==message) return Response.json({error:"Message ID is already in use."},{status:409,headers});
      return Response.json(existing,{status:existing.status==="pending" ? 202 : 200,headers});
    }
    const [additional]=second ? await companionDb<SocialTurn[]>(table+"?on_conflict=id",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
      body:JSON.stringify(planned[1]),
    }).catch(()=>[]) : [];
    const immediate=[claimed,...(additional ? [additional] : [])].filter(row=>row.reply_due_at &&
      Date.parse(row.reply_due_at)-now.getTime()<=15000);
    if (immediate.length) after(async ()=>{
      await Promise.all(immediate.map(async row=>{
        const wait=Date.parse(row.reply_due_at ?? "")-Date.now();
        if (wait>0) await new Promise(resolve=>setTimeout(resolve,wait+20));
        await resolveSocialReply(row).catch(()=>undefined);
      }));
    });
    return Response.json(claimed,{status:202,headers});
  } catch {
    return Response.json({error:"Conversation unavailable."},{status:503,headers});
  }
}

export async function PATCH(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview" ||
      process.env.SUPABASE_URL?.replace(/\/$/,"")!=="https://mvkpgxqpcwsrdiqywohk.supabase.co") {
    return new Response(null,{status:404,headers});
  }
  const {thread,id}=await request.json().catch(()=>({})) ?? {};
  if (!isSocialThread(thread) || typeof id!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
    return Response.json({error:"Invalid reply retry."},{status:400,headers});
  }
  try {
    const row=await requeueUnstartedSocialReply(thread,id,new Date());
    if (!row) return Response.json({error:"This reply can’t be retried without risking a duplicate."},{status:409,headers});
    after(async()=>{await resolveSocialReply(row).catch(()=>undefined);});
    return Response.json(row,{status:202,headers});
  } catch {
    return Response.json({error:"Couldn’t retry the reply."},{status:503,headers});
  }
}
