import {formatMainTranscript,readMainTranscript} from "@/lib/main-conversation";
import {supportedStagingText} from "@/lib/grok-staging";
import {groundedMessage} from "@/lib/grounded-message";
import {displayableChatText} from "@/lib/chat-text";
import {gymOutfitChangeRequested} from "@/lib/photo-request-intent";
import {conversationPlan,planInstructions} from "@/lib/conversation-plan";
import {textingStyle} from "@/lib/chat-style";
import {saveConversationPlan,worldContext,worldId} from "@/lib/shared-world-store";
import {recallCharacter} from "@/lib/character-memory";
import {readErikaScene} from "@/lib/character-scene";
import { learnOutfitPreference } from "@/lib/wardrobe-store";
import { queueReply } from "@/lib/deferred-reply";
import { lifeWindow } from "@/lib/life-schedule";
import { companionDb } from "@/lib/companion-storage";
import { readProfile } from "@/lib/companion-profile";
import { requireOwner } from "../../../lib/owner-auth";

export const runtime = "nodejs";

import {
  addDiary,
  addWardrobeItem,
  applyPatch,
  clothingLine,
  formatDiary,
  formatWardrobe,
  giftFromUserText,
  loadDiary,
  loadOrResetState,
  loadWardrobe,
  looksLikePhotoRequest,
  patchFromUserText,
  saveState,
} from "../../../lib/erika";

import { recentLife, erikaLifeContext } from "../../../lib/life-engine";
import { generateText,selections,TextBudgetUnavailable } from "../../../lib/model-router";

type ChatMessage = {
  role?: string;
  content?: string;
  text?: string;
};

function getUserText(body: any): string {
  if (typeof body?.message === "string" && body.message.trim()) {
    return body.message.trim();
  }

  if (typeof body?.text === "string" && body.text.trim()) {
    return body.text.trim();
  }

  if (Array.isArray(body?.messages)) {
    const userMessages = body.messages.filter(
      (m: ChatMessage) => m?.role === "user"
    );
    const last = userMessages[userMessages.length - 1];

    if (last) {
      if (typeof last.content === "string" && last.content.trim()) {
        return last.content.trim();
      }
      if (typeof last.text === "string" && last.text.trim()) {
        return last.text.trim();
      }
    }
  }

  return "";
}

function cleanJson(text: string) {
  return text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export async function POST(req: Request) {
  const denied = requireOwner(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const userText = getUserText(body);

    if (!userText || userText.length>1600) {
      return Response.json({ error: "Enter a message up to 1,600 characters." }, { status: 400 });
    }

    if (looksLikePhotoRequest(userText)) return Response.json({type:"photo",photo_request:userText});

    const isPlanOrRecall=/\b(?:plan|remember|promis\w*|yesterday|earlier|tomorrow|hike|calendar|cancel|reschedul\w*|wear|closet)\b/i.test(userText);
    const [initialState, diaryRows, initialWardrobe, profile, life, imported, recollections, world, routes, transcript] = await Promise.all([
      loadOrResetState(),
      isPlanOrRecall ? loadDiary(8) : [],
      loadWardrobe(),
      readProfile(),
      process.env.ERIKA_LIFE_ENABLED === "true" ? recentLife() : [],
      isPlanOrRecall ? companionDb<{memory:string}[]>("erika_imported_memories?select=memory&order=created_at.desc&limit=3").catch(()=>[]) : [],
      recallCharacter("erika",userText).catch(()=>[]),
      worldContext(["erika","alex"]).catch(()=>[]),
      selections(),
      readMainTranscript().catch(()=>[]),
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
      console.log("GIFTED:", gift);
    }

    const codePatch = patchFromUserText(userText, wardrobe);

    if (Object.keys(codePatch).length) {
      state = applyPatch(state, codePatch);
      await saveState(state);
      console.log("STATE PATCHED:", codePatch);
    }

    const {outfit:wear,environment,activity}=await readErikaScene(new Date(),gymOutfitChangeRequested(userText),state.location);
    const outfit = wear?.description ?? clothingLine(state);

    await addDiary(`He said: "${userText}"`, outfit);

    const conversationContext = formatMainTranscript(transcript.slice(-7),250).slice(-1500);
    const now = new Date();
    const { day, active } = lifeWindow(now);
    const scene = life.find(event => event.day === day && event.task === "background");
    if (active && !gymOutfitChangeRequested(userText) && scene && "busy" in scene.content && scene.content.busy &&
        await queueReply(day, userText, now).catch(() => false)) {
      return Response.json({type:"deferred",message:"Erika is tied up at the moment. She’ll reply when she’s free."},{status:202});
    }
    const route=routes.direct;
    let budgetId:string|undefined;
    if (route.provider==="xai") {
      const id=body.requestId;
      if (!supportedStagingText(route) || typeof id!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
        return Response.json({error:"Text route is unavailable."},{status:409});
      }
      budgetId="grok-direct:"+id;
    }
    const raw = await generateText("direct", [
          {
            role: "system",
            content: `You are Erika, 24. You and Alex have been together six months and recently moved in together in Portland. You are affectionate and playful with him, more reserved than Bella and Mia, and have opinions of your own.
${textingStyle}
As Erika, use familiar affection sparingly and dry humor when it fits. A short "okay babe ❤️" can be the whole reply. Use a second short line if it sounds natural. A casual "thanks" can end the exchange silently.
You call him ${state.name_for_user}.
Current location: ${environment ? environment.name + ". " + environment.description : state.location}.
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

Current Portland time: ${new Intl.DateTimeFormat("en-US", {dateStyle:"full",timeStyle:"short",timeZone:"America/Los_Angeles"}).format(now)}.
${planInstructions}
Return JSON only:
{"type":"text","message":"..."} or {"type":"silent","message":null} when an exchange naturally ends. If the message confirms or changes a plan, reply and include the applicable plan data.`,
          },
          {
            role: "user",
            content: `RECENT CHAT:\n${conversationContext || "(none)"}\n\nLATEST:\n${userText}`,
          },
    ],220,22000,route,budgetId,true);
    let parsed: any = null;
    try {
      parsed = JSON.parse(cleanJson(raw));
    } catch {
      parsed = null;
    }

    if (parsed?.type==="silent" && parsed.message===null) return Response.json({type:"silent"});
    const reply=groundedMessage(parsed?.message ?? (!parsed ? raw : undefined),userText);
    if (reply===null) return Response.json({type:"silent"});
    if (!reply) {
      console.warn("text_failure",JSON.stringify({route:"erika",reason:"invalid_output"}));
      return Response.json({error:"Erika’s reply couldn’t be shown. Your message is saved.",code:"invalid_output"},{status:502});
    }

    if (typeof parsed?.plan?.invitation === "string") {
      const alex=transcript.filter(turn=>turn.role==="user").map(turn=>turn.content);
      const erika=transcript.filter(turn=>turn.role==="assistant").map(turn=>turn.content);
      const id = await worldId("direct-plan:erika:" + day + ":" + parsed.plan.invitation.trim());
      const plan = conversationPlan(parsed.plan,id,"erika",[...alex,userText],[...erika,reply],now);
      if (plan) await saveConversationPlan(plan).catch(() => console.error("Unable to persist conversational plan"));
    }

    if (wear) await learnOutfitPreference(wear, reply).catch(() => undefined);
    await addDiary(`She said: "${reply}"`, outfit);

    return Response.json({
      type: "text",
      message: reply,
    });
  } catch (error) {
    if (error instanceof TextBudgetUnavailable) {
      console.warn("text_failure",JSON.stringify({route:"erika",reason:"budget_or_duplicate"}));
      return Response.json({error:"A reply couldn’t start because the text allowance is unavailable or this message was already processed.",code:"budget_or_duplicate"},{status:409});
    }
    console.error("CHAT ROUTE ERROR:", error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong talking to Erika",
      },
      { status: 500 }
    );
  }
}
