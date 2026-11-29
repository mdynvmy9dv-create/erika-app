import {conversationPlan,planInstructions} from "@/lib/conversation-plan";
import {textingStyle} from "@/lib/chat-style";
import {saveConversationPlan,worldContext,worldId} from "@/lib/shared-world-store";
import {recallCharacter} from "@/lib/character-memory";
import { getVisualEnvironment } from "@/lib/visual-environments";
import { advanceWardrobe, learnOutfitPreference } from "@/lib/wardrobe-store";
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
import { generateText } from "../../../lib/model-router";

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

function getConversationContext(body: any): string {
  if (!Array.isArray(body?.messages)) return "";

  return body.messages
    .slice(-20)
    .map((m: ChatMessage) => {
      const role = m?.role === "assistant" ? "Erika" : "User";
      const text =
        typeof m?.content === "string"
          ? m.content
          : typeof m?.text === "string"
          ? m.text
          : "";
      return text ? `${role}: ${text}` : "";
    })
    .filter(Boolean)
    .join("\n");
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

    if (!userText) {
      return Response.json({ error: "Message is required" }, { status: 400 });
    }

    let state = await loadOrResetState();
    const diary = await loadDiary(12);
    let wardrobe = await loadWardrobe();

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

    const codePatch = looksLikePhotoRequest(userText) ? {} : patchFromUserText(userText, wardrobe);

    if (Object.keys(codePatch).length) {
      state = applyPatch(state, codePatch);
      await saveState(state);
      console.log("STATE PATCHED:", codePatch);
    }

    const wantPhoto = looksLikePhotoRequest(userText);
    const wear = await advanceWardrobe().catch(() => null);
    const environment = await getVisualEnvironment(wear,state.location).catch(() => null);
    const outfit = wear?.description ?? clothingLine(state);

    await addDiary(`He said: "${userText}"`, outfit);

    const conversationContext = getConversationContext(body);
    const [profile, life] = await Promise.all([readProfile(), process.env.ERIKA_LIFE_ENABLED === "true" ? recentLife() : []]);
    const now = new Date();
    const { day, active } = lifeWindow(now);
    const scene = life.find(event => event.day === day && event.task === "background");
    if (active && !wantPhoto && scene && "busy" in scene.content && scene.content.busy &&
        await queueReply(day, userText, now).catch(() => false)) {
      return Response.json({type:"deferred",message:"Erika is tied up at the moment. She’ll reply when she’s free."},{status:202});
    }
    const imported = await companionDb<{memory:string}[]>("erika_imported_memories?select=memory&order=created_at.desc&limit=8").catch(() => []);
    const recollections = await recallCharacter("erika",userText).catch(()=>[]);
    const world = await worldContext(["erika","alex"]).catch(()=>[]);
    const raw = await generateText("direct", [
          {
            role: "system",
            content: `You are Erika, 24. You and Alex have been together six months and recently moved in together in Portland. You are affectionate and playful with him, more reserved than Bella and Mia, and have opinions of your own.
${textingStyle}
Text naturally and vary length with your mood and circumstances. A simple okay or yes can be enough. Share experiences and plans, have your own opinions, and disagree warmly when it fits. If your activity makes you unavailable, say when you might check back instead of promising an actual delivery time.
You call him ${state.name_for_user}.
Current location: ${environment ? environment.name + ". " + environment.description : state.location}.
Current scheduled activity: ${wear?.reason ?? "unspecified"}.
You are wearing: ${outfit}.
Never describe different clothes than that unless he just told you to change.
Never mention being an AI.
If he gifted clothes, thank him and you now own them.
Use the diary when he asks what happened earlier. Use saved life events and memories as context. Avoid claiming that unconfirmed events have happened.

CHARACTER PROFILE:
${JSON.stringify(profile)}

RECENT LIFE AND MEMORIES:
${JSON.stringify(erikaLifeContext(life))}

SHARED WORLD RECORDS VISIBLE TO ALEX AND ERIKA:
${JSON.stringify(world)}

PERSONAL RECOLLECTIONS:
${JSON.stringify(recollections)}

IMPORTED KINDROID MEMORIES:
${JSON.stringify(imported.map(row => row.memory.slice(0, 1200)))}

CLOSET:
${formatWardrobe(wardrobe)}

DIARY:
${formatDiary(diary)}

Current Portland time: ${new Intl.DateTimeFormat("en-US", {dateStyle:"full",timeStyle:"short",timeZone:"America/Los_Angeles"}).format(now)}.
${planInstructions}
Return JSON only:
{"type":"text","message":"..."}
or
{"type":"photo","message":"...","photo_direction":"Describe the requested clothing, pose, framing, or setting faithfully. Leave out unspecified details."}`,
          },
          {
            role: "user",
            content: `RECENT CHAT:\n${conversationContext || "(none)"}\n\nLATEST:\n${userText}`,
          },
    ]);
    let parsed: any = null;
    try {
      parsed = JSON.parse(cleanJson(raw));
    } catch {
      parsed = {
        type: wantPhoto ? "photo" : "text",
        message: raw || "Hey.",
      };
    }

    const reply =
      typeof parsed?.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : wantPhoto
        ? "Here you go 😉"
        : "Hey.";

    if (!wantPhoto && typeof parsed?.plan?.invitation === "string") {
      const history = Array.isArray(body.messages) ? (body.messages as ChatMessage[]).slice(-20) : [];
      const alex = history.filter(turn => turn.role === "user").map(turn => turn.content ?? turn.text ?? "");
      const erika = history.filter(turn => turn.role === "assistant").map(turn => turn.content ?? turn.text ?? "");
      const id = await worldId("direct-plan:erika:" + day + ":" + parsed.plan.invitation.trim());
      const plan = conversationPlan(parsed.plan,id,"erika",[...alex,userText],[...erika,reply],now);
      if (plan) await saveConversationPlan(plan).catch(() => console.error("Unable to persist conversational plan"));
    }

    if (wear) await learnOutfitPreference(wear, reply).catch(() => undefined);
    await addDiary(`She said: "${reply}"`, outfit);

    const isPhoto = wantPhoto;

    if (isPhoto) {
      const photoPrompt = typeof parsed?.photo_direction === "string" && parsed.photo_direction.length <= 800
        ? parsed.photo_direction.trim() : "";

      return Response.json({
        type: "photo",
        message: reply,
        photo_prompt: photoPrompt,
        photo_request: userText,
      });
    }

    return Response.json({
      type: "text",
      message: reply,
    });
  } catch (error) {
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
