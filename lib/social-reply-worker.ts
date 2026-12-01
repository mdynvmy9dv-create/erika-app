import {worldContext} from "./shared-world-store.ts";
import {groupAudience} from "./shared-world.ts";
import {recentCharacterOutreach} from "./social-outreach.ts";
import {memoriesFromExplicitFact,memoriesFromTurn,recallCharacter,recordCharacterMemories,type MemoryCharacter} from "./character-memory.ts";
import {portlandTime} from "./life-schedule.ts";
import {companionDb} from "./companion-storage.ts";
import {generateText,selections,TextBudgetUnavailable} from "./model-router.ts";
import {parseSocialReply,socialReplyContext,type SocialThread,type SocialTurn} from "./social-threads.ts";

export const socialTurnTable="erika_social_turns";


export async function recentSocialTurns(thread:SocialThread) {
  const rows=await companionDb<SocialTurn[]>(socialTurnTable+"?thread=eq."+thread+"&select=*&order=created_at.desc,id.desc&limit=30");
  return rows.reverse();
}

export async function resolveSocialReply(row:SocialTurn, now=new Date()) {
  const lease=now.toISOString();
  const leaseExpiry=encodeURIComponent(new Date(now.getTime()-120000).toISOString());
  const path=socialTurnTable+"?id=eq."+row.id+"&status=eq.pending";
  const [claimed]=await companionDb<SocialTurn[]>(path+"&reply_due_at=lte."+encodeURIComponent(lease)+
    "&or=(reply_working_at.is.null,reply_working_at.lt."+leaseExpiry+")",{
    method:"PATCH", headers:{Prefer:"return=representation"},body:JSON.stringify({reply_working_at:lease}),
  });
  if (!claimed) return false;
  const started=performance.now();
  const owner=path+"&reply_working_at=eq."+encodeURIComponent(lease);
  try {
    const {speaker,thread,message}=claimed;
    const [routes,history,remembered,outreach,world]=await Promise.all([
      selections(),
      recentSocialTurns(thread),
      recallCharacter(speaker.toLowerCase() as MemoryCharacter,message,thread==="group").catch(()=>[]),
      thread==="group" ? [] : recentCharacterOutreach(thread).catch(()=>[]),
      worldContext(thread==="group" ? groupAudience : ["alex",thread]).catch(()=>[]),
    ]);
    const {day,hour}=portlandTime(now);
    const context=socialReplyContext(thread,speaker,history.filter(item=>item.created_at<=row.created_at),message,
      day,remembered,outreach.slice(0,3),world,hour);
    const contextReady=performance.now();
    const {reply,memory}=parseSocialReply(await generateText("direct",context,220,22000,routes.direct,"social-thread:"+row.id,true),message);
    const replyReady=performance.now();
    const [saved]=await companionDb<SocialTurn[]>(owner,{
      method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({reply,status:reply===null ? "silent" : "done"}),
    });
    if (saved) console.info("social_reply_timing",JSON.stringify({
      thread, outcome:saved.status,
      intentionalMs:Math.max(0,Date.parse(claimed.reply_due_at ?? lease)-Date.parse(claimed.created_at)),
      schedulerMs:Math.max(0,Date.parse(lease)-Date.parse(claimed.reply_due_at ?? lease)),
      contextMs:Math.round(contextReady-started),
      inferencePathMs:Math.round(replyReady-contextReady),
      persistMs:Math.round(performance.now()-replyReady),
    }));
    if (saved) await recordCharacterMemories([...memoriesFromTurn(saved),...(memory ? memoriesFromExplicitFact(saved,memory) : [])]).catch(()=>undefined);
    return !!saved;
  } catch (error) {
    const message=error instanceof Error ? error.message : "";
    const reason=error instanceof TextBudgetUnavailable ? "budget_or_duplicate"
      : message.includes("context envelope") ? "context_limit"
      : /conversational reply|Missing reply/.test(message) ? "invalid_output"
      : "reply_failed";
    console.warn("text_failure",JSON.stringify({route:row.thread,reason}));
    await companionDb(owner,{method:"PATCH",body:JSON.stringify({status:"failed",failure_code:reason})});
    return false;
  }
}

export async function drainSocialReplies(now:Date) {
  const due=encodeURIComponent(now.toISOString());
  const expired=encodeURIComponent(new Date(now.getTime()-120000).toISOString());
  const rows=await companionDb<SocialTurn[]>(socialTurnTable+"?status=eq.pending&reply_due_at=lte."+due+
    "&or=(reply_working_at.is.null,reply_working_at.lt."+expired+")&order=reply_due_at.asc&limit=3");
  const results=await Promise.allSettled(rows.map(row=>resolveSocialReply(row,now)));
  return {claimed:rows.length,completed:results.filter(result=>result.status==="fulfilled" && result.value).length};
}
