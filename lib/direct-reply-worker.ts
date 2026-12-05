import {threadAffect,parseTurnState} from "./thread-affect.ts";
import {recordedShiftReply} from "./direct-shift-gate.ts";
import {readDirectGrounding} from "./direct-grounding.ts";
import process from "node:process";
import {directQueueEnabled} from "./direct-queue-policy.ts";
import {formatMainTranscript,readMainTranscript} from "./main-conversation.ts";
import {supportedStagingText} from "./grok-staging.ts";
import {groundedMessage} from "./grounded-message.ts";
import {displayableChatText} from "./chat-text.ts";
import {conversationPlan,planInstructions} from "./conversation-plan.ts";
import {getCharacterStyle,textingStyle} from "./chat-style.ts";
import {persistErikaState,phoneUnavailableUntil,saveConversationPlan,worldContext,worldId} from "./shared-world-store.ts";
import {mentionedCareerMilestone,readCareerMilestone,withCareerMilestone} from "./career-continuity.ts";
import {fictionalSpendingSignal,withFictionalSpending} from "./fictional-economy.ts";
import {readContinuity,replyAffect,withReplyContinuity} from "./character-continuity.ts";
import {recallCharacter} from "./character-memory.ts";
import {readErikaScene} from "./character-scene.ts";
import { learnOutfitPreference } from "./wardrobe-store.ts";
import {optionalContext} from "./conversation-revision.ts";
import { lifeWindow } from "./life-schedule.ts";
import { companionDb,companionRpc } from "./companion-storage.ts";
import { readProfile } from "./companion-profile.ts";


import {
  addWardrobeItem,
  applyPatch,
  clothingLine,
  formatDiary,
  formatWardrobe,
  giftFromUserText,
  loadDiary,
  loadState,
  loadWardrobe,
  patchFromUserText,
} from "./erika.ts";

import { recentLife, erikaLifeContext } from "./life-engine.ts";
import { generateTextWithUsage,selections,TextBudgetUnavailable } from "./model-router.ts";


const cleanJson=(text:string)=>text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,"").trim();

type Job={target_revision:number;request_id:string;first_message_id:number;queued_at:string;due_at:string;attempts:number};
export async function resolveDirectReply(requestId:string|null=null, simulatedNow?:Date, generate=generateTextWithUsage) {
  if (!directQueueEnabled()) return {type:"deferred" as const};
  const lease=crypto.randomUUID();
  const [job]=await companionRpc<Job[]>("erika_claim_direct",{request_key:requestId,lease_key:lease});
  if (!job) return {type:"deferred" as const};
  const claimedAt=Date.now();
  const started=performance.now();
  const expected=job.target_revision;
  let startedAttempt=false;
  const release=(at:Date,terminal=false,failedAttempt=false)=>companionRpc("erika_release_direct",{
    lease_key:lease,resume_at:at.toISOString(),terminal,failed_attempt:failedAttempt,
  });
  try {
    const until=await phoneUnavailableUntil("erika",simulatedNow ?? new Date());
    if (until) {await release(new Date(until));return {type:"deferred" as const};}
    const unread=await companionDb<{text:string;metadata:{erika_source_id?:string}}[]>(
      "messages?conversation_id=eq.main&type=eq.text&role=eq.user&id=gte."+job.first_message_id+
      "&select=text,metadata&order=id.asc&limit=101");
    if (!unread.length || unread.length>100) throw Error("Unread context unavailable");
    const latest=unread.at(-1)!;
    if (latest.metadata?.erika_source_id!=="direct-user:"+job.request_id) {
      await release(new Date());return {type:"deferred" as const};
    }
    const userText=latest.text;
    const isPlanOrRecall=/\b(?:plan|remember|promis\w*|yesterday|earlier|tomorrow|hike|calendar|cancel|reschedul\w*|wear|closet)\b/i.test(userText);
    const now=simulatedNow ?? new Date();
    const [initialState, diaryRows, initialWardrobe, profile, life, imported, recollections, world, routes, transcript, continuity, spending, career, grounding] = await Promise.all([
      loadState(),
      isPlanOrRecall ? optionalContext("diary",()=>loadDiary(8),[]) : [],
      loadWardrobe(),
      readProfile(),
      process.env.ERIKA_LIFE_ENABLED === "true" ? recentLife() : [],
      isPlanOrRecall ? companionDb<{memory:string}[]>("erika_imported_memories?select=memory&order=created_at.desc&limit=3") : [],
      recallCharacter("erika",userText),
      worldContext(["erika","alex"]),
      selections(),
      readMainTranscript(),
      readContinuity("erika","private",userText),
      fictionalSpendingSignal("erika","private",userText),
      readCareerMilestone("erika","private"),
      readDirectGrounding(now,unread,userText),
    ]);
    const diary=diaryRows.filter(entry=>displayableChatText(entry.summary.replace(/^She said: "/,"")));
    let state=initialState;
    let wardrobe=initialWardrobe;

    const gift = giftFromUserText(userText);
    if (gift) {
      const already = wardrobe.some(
        (item) => item.name.toLowerCase() === gift.name.toLowerCase()
      );
      if (!already) {
        await addWardrobeItem(gift.slot, gift.name);
        wardrobe = await loadWardrobe();
      }
    }

    const codePatch = patchFromUserText(userText, wardrobe);

    if (Object.keys(codePatch).length) {
      const patched = applyPatch(state,codePatch);
      if (!await persistErikaState(state.updated_at,{...codePatch,scene_at:patched.scene_at})) {
        await release(new Date());
        return {type:"deferred" as const};
      }
      state=patched;
    }

    const {outfit:wear,environment,activity,location,clothing}=await readErikaScene(simulatedNow ?? new Date(),state);
    const outfit = clothing || clothingLine(state);

    const conversationContext = formatMainTranscript(transcript.slice(-7),250).slice(-1500);

    const {day}=lifeWindow(now);
    const route=routes.direct;
    if (!supportedStagingText(route)) throw new TextBudgetUnavailable();
    const admitted=await companionRpc<boolean>("erika_start_direct_attempt",{lease_key:lease,expected});
    if (!admitted) {await release(new Date());return {type:"deferred" as const};}
    startedAttempt=true;
    // Distinct bounded attempts retain any ambiguous reservations rather than releasing them.
    const budgetId="grok-direct:"+job.request_id+":"+lease;
    const contextReady=performance.now();
    const scheduleReply=await recordedShiftReply(userText,transcript,simulatedNow ?? new Date());
    const affectContext=scheduleReply===null ? await optionalContext("thread_affect",()=>threadAffect("main","erika","alex"),"") : "";
    const provider = scheduleReply===null ? await generate("direct", withCareerMilestone(withFictionalSpending(withReplyContinuity([
          {
            role: "system",
            content: `You are Erika, 24. You and Alex have been together six months and recently moved in together in Portland. You are affectionate and playful with him, more reserved than Bella and Mia, and have opinions of your own.
${textingStyle}
${getCharacterStyle("Erika","alex")}
You call him ${state.name_for_user}.
Current location: ${environment ? environment.name + ". " + environment.description : location}.
Current scheduled activity: ${activity}.
You are wearing: ${outfit}.
Never describe different clothes than that unless he just told you to change.
Never mention being an AI.
If he gifted clothes, thank him and you now own them.
When Alex is telling a story, discussing a character, or asking a hypothetical, keep his real life separate from the scenario. Speak about the fictional person. Do not turn their job, feelings, savings or obligations into facts about Alex. When giving advice about Alex himself, leave unshared constraints open.
Use the diary when he asks what happened earlier. Use saved life events and memories as context. Avoid claiming that unconfirmed events have happened.

CHARACTER PROFILE:
${JSON.stringify(profile).slice(0,1400)}

RECENT LIFE AND MEMORIES:
${JSON.stringify(erikaLifeContext(life).slice(0,4)).slice(0,1400)}

SHARED WORLD RECORDS VISIBLE TO ALEX AND ERIKA:
${JSON.stringify(world.slice(0,4)).slice(0,1100)}

PERSONAL RECOLLECTIONS:
${JSON.stringify(recollections).slice(0,1100)}

IMPORTED KINDROID MEMORIES:
${JSON.stringify(imported.map(row => row.memory.slice(0, 240)))}

CLOSET:
${isPlanOrRecall ? formatWardrobe(wardrobe).slice(0,420) : ""}

DIARY:
${formatDiary(diary).slice(0,500)}

${grounding}
${affectContext}
${planInstructions}
Optional fields: affect {kind,intensity (1-100)}, intention {action: open/fulfill/stall,summary}, disclose_memory_ids (authorized memory IDs only). Omit unsupported state. Return JSON only:
{"type":"text","message":"..."} or {"type":"silent","message":null} when an exchange naturally ends. If the message confirms or changes a plan, reply and include the applicable plan data.`,
          },
          {
            role: "user",
            content: `RECENT CHAT:\n${conversationContext || "(none)"}\n\nUNANSWERED MESSAGES (oldest first):\n${unread.map(turn=>turn.text).join("\n")}`,
          },
    ],continuity),spending),career),220,22000,route,budgetId,true) : {content:JSON.stringify({type:"text",message:scheduleReply}),latencyMs:0,upstreamProviderMs:0,routerOverheadMs:0};
    const raw=provider.content;
    const replyReady=performance.now();
    let parsed: any = null;
    try {
      parsed = JSON.parse(cleanJson(raw));
    } catch {
      parsed = null;
    }

    const reply=parsed?.type==="silent" && parsed.message===null ? null :
      groundedMessage(parsed?.message ?? (!parsed ? raw : undefined),userText);
    if (reply===undefined) throw Error("Invalid reply");
    const affect=replyAffect(raw);
    const milestone=mentionedCareerMilestone(reply,career);
    const committed=await companionRpc<boolean>(milestone ? "erika_finish_direct_milestone" : "erika_finish_direct_continuity",{lease_key:lease,expected,body:reply,outfit_text:outfit,
      turn_state:parseTurnState(raw),reaction:affect.reaction,coping_style:affect.coping,...(milestone ? {milestone} : {})});
    const ended=performance.now();
    console.info("direct_reply_timing",JSON.stringify({context_load_ms:Math.round(contextReady-started),
      provider_inference_ms:provider.latencyMs,upstream_provider_ms:provider.upstreamProviderMs,
      router_overhead_ms:provider.routerOverheadMs,intentional_pacing_ms:Math.max(0,Date.parse(job.due_at)-Date.parse(job.queued_at)),
      scheduler_wait_ms:Math.max(0,claimedAt-Date.parse(job.due_at)),persistence_ms:Math.round(ended-replyReady),
      client_delivery_ms:null,outcome:committed?"done":"stale"}));
    if (!committed) {await release(new Date());return {type:"deferred" as const};}
    if (reply===null) return {type:"silent" as const};
    if (typeof parsed?.plan?.invitation === "string") {
      const alex=transcript.filter(turn=>turn.role==="user").map(turn=>turn.content);
      const erika=transcript.filter(turn=>turn.role==="assistant").map(turn=>turn.content);
      const id = await worldId("direct-plan:erika:" + day + ":" + parsed.plan.invitation.trim());
      const plan = conversationPlan(parsed.plan,id,"erika",[...alex,userText],[...erika,reply],now);
      if (plan) await saveConversationPlan(plan).catch(() => console.error("Unable to persist conversational plan"));
    }

    if (wear) await learnOutfitPreference(wear, reply).catch(() => undefined);


    return {type:"text" as const,message:reply};
  } catch (error) {
    const budget=error instanceof TextBudgetUnavailable;
    await release(new Date(Date.now()+5000),budget,!startedAttempt);
    return {type:"error" as const,code:budget?"budget_or_duplicate":"reply_unavailable"};
  }
}
