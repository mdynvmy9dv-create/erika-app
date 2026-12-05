import {getCharacterStyle} from "./chat-style.ts";
import {socialCharacters} from "./social-context.ts";
import {threadAffect,parseTurnState} from "./thread-affect.ts";
import {isThreadMember,type Participant} from "./conversation-audience.ts";
import {socialShiftReply} from "./social-shift-gate.ts";
import {phoneUnavailableUntil,worldContext} from "./shared-world-store.ts";
import {groupAudience} from "./shared-world.ts";
import {recentCharacterOutreach} from "./social-outreach.ts";
import {memoriesFromExplicitFact,memoriesFromTurn,recallCharacter,type MemoryCharacter} from "./character-memory.ts";
import {mentionedCareerMilestone,readCareerMilestone,withCareerMilestone} from "./career-continuity.ts";
import {fictionalSpendingSignal,withFictionalSpending} from "./fictional-economy.ts";
import {readContinuity,replyAffect,withReplyContinuity} from "./character-continuity.ts";
import {portlandTime} from "./life-schedule.ts";
import {conversationRevision,optionalContext} from "./conversation-revision.ts";
import {companionDb,companionRpc} from "./companion-storage.ts";
import {generateTextWithUsage,selections,TextBudgetUnavailable} from "./model-router.ts";
import {parseSocialReply,socialReplyContext,type SocialThread,type SocialTurn} from "./social-threads.ts";

export const socialTurnTable="erika_social_turns";


export async function recentSocialTurns(thread:SocialThread) {
  const rows=await companionDb<SocialTurn[]>(socialTurnTable+"?thread=eq."+thread+"&select=*&order=created_at.desc,id.desc&limit=30");
  return rows.reverse();
}

export async function resolveSocialReply(row:SocialTurn, now=new Date(), generate=generateTextWithUsage, onSilence?:(reason:"echo_suppressed"|"model_silent")=>void) {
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
    const expected=await conversationRevision(thread);
    if (!isThreadMember(thread,"alex")) {
      const author=(claimed as SocialTurn & {author?:Participant}).author;
      const recipient=speaker.toLowerCase() as MemoryCharacter;
      if (!author || author==="alex" || author===recipient ||
          !isThreadMember(thread,author) || !isThreadMember(thread,recipient)) throw Error("Invalid peer audience");
      const [history,memory,candidates]=await Promise.all([
        recentSocialTurns(thread),
        companionRpc<{recollection:string;learned_from:string|null}[]>("erika_read_peer_memory",
          {requested_thread:thread,viewer:recipient}),
        companionRpc<{id:string;confidential:boolean}[]>("erika_peer_disclosure_candidates",{scope:thread,actor:recipient}),
      ]);
      const visible=history.filter(turn=>turn.thread===thread && turn.status==="done").slice(-6);
      const schedule=await socialShiftReply(speaker,thread,message,[],now);
      let reply=schedule;
      let turnState:ReturnType<typeof parseTurnState>=null;
      if (schedule===null) {
        const [routes,affectContext]=await Promise.all([selections(),optionalContext("thread_affect",()=>threadAffect(thread,recipient,author),"")]);
        const provider=await generate("direct",[
          {role:"system",content:"Write one short reply as "+speaker+", replying to "+author+". "+socialCharacters[speaker]+" "+getCharacterStyle(speaker,author)+" Use only this conversation and its authorized recollections. Respond to the latest line in your own words. Return JSON with reply (text or null), optional affect {kind,intensity (1-100)}, intention {action: open/fulfill/stall,summary}, and disclose_memory_ids (candidate IDs you choose to evaluate; never invent IDs or reveal candidate content). "+affectContext},
          {role:"user",content:JSON.stringify({author,message,history:visible,memory:memory.slice(0,5),disclosureCandidates:candidates})},
        ],220,22000,routes.direct,"social-thread:"+row.id+":"+expected,true);
        const parsed=parseSocialReply(provider.content,message);
        reply=parsed.reply;
        turnState=parsed.turnState;
        const normalize=(line:string)=>line.trim().toLowerCase().replace(/[\p{P}\s]+/gu,"");
        if(reply && normalize(reply)===normalize(message)){
          reply=null;
          onSilence?.("echo_suppressed");
        }else if(reply===null) onSilence?.("model_silent");
      }
      const [saved]=await companionRpc<SocialTurn[]>("erika_finish_social_revision",{
        turn_id:claimed.id,owned_lease:lease,expected,body:reply,recollections:[],turn_state:turnState,
      });
      if(saved && turnState) for(const origin of turnState.disclose_memory_ids) {
        await companionRpc("erika_disclose_peer_memory",{origin,source_character:recipient,destination:thread});
      }
      return !!saved;
    }
    const [routes,history,remembered,outreach,world,unanswered,unavailableUntil,continuity,spending,career]=await Promise.all([
      selections(),
      recentSocialTurns(thread),
      recallCharacter(speaker.toLowerCase() as MemoryCharacter,message,thread==="group"),
      thread==="group" ? [] : optionalContext("character_outreach",()=>recentCharacterOutreach(thread),[]),
      worldContext(thread==="group" ? groupAudience : ["alex",thread]),
      companionDb<SocialTurn[]>(socialTurnTable+"?thread=eq."+thread+
        "&or=(initiated_by_character.is.false,initiated_by_character.is.null)&status=eq.pending&order=created_at.desc,id.desc&limit=101"),
      phoneUnavailableUntil(speaker.toLowerCase() as MemoryCharacter,now),
      readContinuity(speaker.toLowerCase() as MemoryCharacter,thread==="group" ? "group" : "private",message,now),
      fictionalSpendingSignal(speaker.toLowerCase() as MemoryCharacter,thread==="group" ? "group" : "private",message),
      readCareerMilestone(speaker.toLowerCase() as MemoryCharacter,thread==="group" ? "group" : "private"),
    ]);
    const latest=history.slice().reverse().find(turn=>!turn.initiated_by_character);
    const target=claimed.reply_parent_id ?? claimed.id;
    if (latest && target!==latest.id && (!claimed.initiated_by_character || claimed.reply_parent_id)) {
      await companionDb(owner,{method:"PATCH",body:JSON.stringify({reply_working_at:null})});
      return false;
    }
    if (unavailableUntil) {
      await companionDb(owner,{method:"PATCH",body:JSON.stringify({reply_due_at:unavailableUntil,reply_working_at:null})});
      return false;
    }
    if (unanswered.length>100) throw Error("Unread context envelope exceeded.");
    const pending=unanswered.slice().reverse();
    const currentMessage=pending.length>1 ? pending.map(turn=>turn.message).join("\n") : message;
    const {day,hour}=portlandTime(now);
    const context=socialReplyContext(thread,speaker,history,currentMessage,day,remembered,outreach.slice(0,3),world,hour);
    const affectContext=await optionalContext("thread_affect",()=>threadAffect(thread,speaker.toLowerCase() as MemoryCharacter,"alex"),"");
    context[0].content+=" "+affectContext;
    const contextReady=performance.now();
    const schedule=await socialShiftReply(speaker,thread,currentMessage,history,now);
    const provider=schedule===null ? await generate("direct",withCareerMilestone(withFictionalSpending(withReplyContinuity(context,continuity),spending),career),220,22000,routes.direct,"social-thread:"+row.id+":"+expected,true) : {content:JSON.stringify({reply:schedule}),latencyMs:0,upstreamProviderMs:0,routerOverheadMs:0};
    const {reply,memory,turnState}=parseSocialReply(provider.content,message);
    const replyReady=performance.now();
    const completed:SocialTurn={...claimed,reply,status:reply===null ? "silent" : "done"};
    const recollections=[...memoriesFromTurn(completed),...(memory ? memoriesFromExplicitFact(completed,memory) : [])];
    const affect=replyAffect(provider.content);
    const milestone=mentionedCareerMilestone(reply,career);
    const [saved]=await companionRpc<SocialTurn[]>(milestone ? "erika_finish_social_milestone" : "erika_finish_social_continuity",{
      turn_id:claimed.id,owned_lease:lease,expected,body:reply,recollections,turn_state:turnState,reaction:affect.reaction,coping_style:affect.coping,...(milestone ? {milestone} : {}),
    });
    console.info("social_reply_timing",JSON.stringify({
      thread, outcome:saved?.status ?? "stale",
      context_load_ms:Math.round(contextReady-started),
      provider_inference_ms:provider.latencyMs,upstream_provider_ms:provider.upstreamProviderMs,
      router_overhead_ms:provider.routerOverheadMs,
      intentional_pacing_ms:Math.max(0,Date.parse(claimed.reply_due_at ?? lease)-Date.parse(claimed.created_at)),
      scheduler_wait_ms:Math.max(0,Date.parse(lease)-Date.parse(claimed.reply_due_at ?? lease)),
      persistence_ms:Math.round(performance.now()-replyReady),
      client_delivery_ms:null,
    }));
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
    "&or=(reply_working_at.is.null,reply_working_at.lt."+expired+")&order=created_at.desc,id.desc&limit=3");
  const results=await Promise.allSettled(rows.map(row=>resolveSocialReply(row,now)));
  return {claimed:rows.length,completed:results.filter(result=>result.status==="fulfilled" && result.value).length};
}
