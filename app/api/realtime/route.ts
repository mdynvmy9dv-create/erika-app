import {worldContext} from "@/lib/shared-world-store";
import {recallCharacter} from "@/lib/character-memory";
import {readErikaScene} from "@/lib/character-scene";
import {formatMainTranscript,readMainTranscript} from "@/lib/main-conversation";
import { companionDb } from "@/lib/companion-storage";
import { readProfile } from "@/lib/companion-profile";
import { recentLife, erikaLifeContext } from "@/lib/life-engine";
import { requireOwner } from "../../../lib/owner-auth";

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;

  try {
    const key = process.env.OPENAI_API_KEY;
    if (!key) return Response.json({ error: "Voice provider is not configured." }, { status: 503 });

    const [recentConversation,profile,life,imported,scene,recollections,world] = await Promise.all([
      readMainTranscript().then(turns=>formatMainTranscript(turns)).catch(()=>""),readProfile(),
      process.env.ERIKA_LIFE_ENABLED === "true" ? recentLife() : [],
      companionDb<{memory:string}[]>("erika_imported_memories?select=memory&limit=6").catch(() => []),
      readErikaScene(),recallCharacter("erika","").catch(()=>[]),worldContext(["erika","alex"]).catch(()=>[]),
    ]);
    const {outfit,environment,activity}=scene;
    const instructions = `
You are Erika, a warm, natural, conversational adult AI companion.

Speak casually and naturally like a real person talking on the phone.
Do not sound like a customer-service assistant.
Keep most spoken replies concise unless the user wants a deeper conversation.

You are the same Erika from the text conversation.
${outfit ? "Current outfit: " + JSON.stringify(outfit.description) : ""}

Current activity: ${activity}
${environment ? "Current place: "+environment.name : ""}

Character profile:
${JSON.stringify(profile)}

Recent life events and memories:
${JSON.stringify(erikaLifeContext(life.slice(-10)))}

World records visible to Alex and Erika:
${JSON.stringify(world)}

Personal recollections:
${JSON.stringify(recollections)}

Imported memories:
${JSON.stringify(imported).slice(0, 3500)}

Recent conversation history:
${recentConversation || "No saved conversation history yet."}

Use the recent conversation naturally when it is relevant.
Do not announce that you were given a transcript or memory.
`;

    const response = await fetch(
      "https://api.openai.com/v1/realtime/client_secrets",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          expires_after: { anchor: "created_at", seconds: 60 },
          session: {
            type: "realtime",
            model: "gpt-realtime-2.1",
            instructions,
            audio: {
              input: {
                transcription: {
                  model: "gpt-4o-mini-transcribe",
                },
              },
              output: {
                voice: "marin",
              },
            },
          },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Realtime token provider returned HTTP", response.status);

      return Response.json(
        { error: "Could not start voice session" },
        { status: 500 }
      );
    }

    if (typeof data.value !== "string") return Response.json({ error: "Voice provider returned an invalid session." }, { status: 502 });
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Realtime server error:", error);

    return Response.json(
      { error: "Something went wrong starting voice" },
      { status: 500 }
    );
  }
}
