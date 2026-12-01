import {readErikaScene} from "@/lib/character-scene";
import {activePhotoStyle} from "@/lib/photo-style-store";
import {phonePhotoPrompt,resolvePhotoPlan} from "@/lib/phone-photography";
import {activeCharacterPhoto} from "@/lib/character-photo-identity";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import type {PhotoConfig} from "@/lib/erika-photo";
import { currentPhotoScene, requestedPhotoScene } from "@/lib/photo-scene";
import { activePhotoConfig } from "@/lib/photo-model-config";
import { downloadPhoto } from "@/lib/photo-download";
import { supabaseAuthHeaders, supabaseServerKey } from "@/lib/supabase-server";
import { photoBucket, photoPath } from "../../../lib/photo-access";
import { erikaPhotoPrediction } from "../../../lib/erika-photo";
import { requireOwner } from "../../../lib/owner-auth";

export const runtime = "nodejs";
export const maxDuration = 120;

import {
  compilePhotoPromptFromState,
  loadState,
} from "../../../lib/erika";

const REPLICATE_API_TOKEN = process.env.REPLICATE_API_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = supabaseServerKey();



const PREDICTIONS_URL = "https://api.replicate.com/v1/predictions";

type Prediction = {
  id: string;
  status: string;
  output?: unknown;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPrediction(prediction: Prediction) {
  let current = prediction;
  let attempts = 0;

  while (
    current.status !== "succeeded" &&
    current.status !== "failed" &&
    current.status !== "canceled" &&
    attempts < 110
  ) {
    await sleep(1000);
    attempts++;

    const response = await fetch(
      `${PREDICTIONS_URL}/${encodeURIComponent(current.id)}`,
      {
        headers: {
          Authorization: `Bearer ${REPLICATE_API_TOKEN}`,
        },
        cache: "no-store",
      }
    );

    const data = await response.json();
    if (!response.ok) throw new Error("Could not check photo status");
    current = data;
  }

  return current;
}

async function generateCharacterPhoto(prompt:string, config:PhotoConfig, composed=false, includesCharacter=true) {
  const response = await fetch(PREDICTIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REPLICATE_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(erikaPhotoPrediction(prompt, config,composed,includesCharacter)),
  });

  if (!response.ok) {
    console.error("Erika photo model rejected prediction", response.status);
    throw new Error("Could not start photo generation");
  }

  const prediction: Prediction = await response.json();
  const result = await waitForPrediction(prediction);

  if (result.status !== "succeeded") {
    throw new Error("Photo generation failed");
  }

  const output = Array.isArray(result.output) ? result.output[0] : result.output;
  if (!output || typeof output !== "string") {
    throw new Error("Model returned no image URL");
  }

  return output;
}

async function saveImage(sourceUrl: string) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing Supabase environment variables");
  }

  const { bytes, contentType, extension } = await downloadPhoto(sourceUrl);

  const fileName = `erika-${Date.now()}-${crypto.randomUUID()}.${extension}`;

  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${photoBucket}/${fileName}`,
    {
      method: "POST",
      headers: {
        ...supabaseAuthHeaders(SUPABASE_SERVICE_ROLE_KEY),
        "Content-Type": contentType,
        "x-upsert": "false",
      },
      body: new Uint8Array(bytes),
    }
  );

  if (!response.ok) {
    throw new Error("Generated photo could not be saved to storage");
  }

  return {
    fileName,
    url: photoPath(fileName),
  };
}

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;

  try {
    if (!REPLICATE_API_TOKEN) {
      return Response.json(
        { error: "Photo generation provider is not configured." },
        { status: 503 }
      );
    }

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return Response.json({ error: "Photo storage is not configured" }, { status: 503 });
    }

    let body: { prompt?: unknown; photoRequest?:unknown; photo_prompt?: unknown; photoPrompt?: unknown; character?:unknown; requestId?:unknown } | null;
    try {
      const text = await request.text();
      body = text ? JSON.parse(text) : null;
    } catch {
      return Response.json({ error: "Invalid photo request" }, { status: 400 });
    }

    const rawPrompt =
      body?.prompt ??
      body?.photo_prompt ??
      body?.photoPrompt ??
      "";

    const character = body?.character ?? "erika";
    if (character !== "erika" && character !== "bella" && character !== "mia") {
      return Response.json({error:"Only supported solo identities can be used here."},{status:400});
    }
    if (character !== "erika") {
      if (process.env.VERCEL_ENV !== "preview") return new Response(null,{status:404});
      const id = body?.requestId;
      if (typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ||
        typeof rawPrompt !== "string" || !rawPrompt.trim() || rawPrompt.length>2000) {
        return Response.json({error:"Use an explicit solo prompt and request ID."},{status:400});
      }
      const config = await activeCharacterPhoto(character);
      if (!config) return Response.json({error:"The solo identity is unavailable."},{status:409});
      const [settings] = await companionDb<{photo_reservation_cents:number}[]>("erika_delivery_settings?id=eq.1&select=photo_reservation_cents");
      if (!settings || !await companionRpc<boolean>("erika_reserve_budget",{event_id:character+"-solo:"+id,amount:settings.photo_reservation_cents})) {
        return Response.json({error:"This request was already used or the staging budget is exhausted."},{status:409});
      }
      const output = await generateCharacterPhoto(rawPrompt.trim(),config);
      const stored = await saveImage(output);
      return Response.json({type:"photo",character,image:stored.url,imageUrl:stored.url});
    }

    const state = await loadState();
    const {outfit,environment,activity,location}=await readErikaScene(new Date(),state);
    const prompt =
      typeof body?.photoRequest === "string" && body.photoRequest.trim()
        ? requestedPhotoScene(body.photoRequest.trim().slice(0,1600), typeof rawPrompt === "string" ? rawPrompt.trim().slice(0,800) : "", outfit, environment)
        : typeof rawPrompt === "string" && rawPrompt.trim()
        ? currentPhotoScene(rawPrompt.trim(), outfit, environment)
        : currentPhotoScene(compilePhotoPromptFromState(state, outfit?.description, !outfit && !environment), outfit, environment);

    const config = await activePhotoConfig();
    if (process.env.VERCEL_ENV === "preview") {
      const id = body?.requestId;
      if (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
        return Response.json({error:"A photo request ID is required."},{status:400});
      }
      const [settings] = await companionDb<{photo_reservation_cents:number}[]>("erika_delivery_settings?id=eq.1&select=photo_reservation_cents");
      if (!settings || !await companionRpc<boolean>("erika_reserve_budget",{event_id:"erika-solo:"+id,amount:settings.photo_reservation_cents})) {
        return Response.json({error:"This request was already used or the staging budget is exhausted."},{status:409});
      }
    }
    const usePhoneStyle=process.env.VERCEL_ENV==="preview" && (typeof body?.photoRequest==="string" || rawPrompt==="");
    const finalMoment={request:typeof body?.photoRequest==="string" ? body.photoRequest.trim().slice(0,1600) : "",
      activity,location:environment?.description ?? location,outfit:outfit?.description ?? ""};
    const plan=resolvePhotoPlan("erika",finalMoment);
    const imageUrl = await generateCharacterPhoto(usePhoneStyle ? phonePhotoPrompt(finalMoment,plan,await activePhotoStyle()) : prompt,
      config,usePhoneStyle,!usePhoneStyle || plan.subject==="character");
    const stored = await saveImage(imageUrl);
    // Update delivery metadata without overwriting a newer scene or outfit.
    await companionDb("erika_state?id=eq.1",{method:"PATCH",
      body:JSON.stringify({last_photo_url:stored.url}),
    }).catch(()=>console.warn("Could not record the last delivered photo"));


    return Response.json({
      type: "photo",
      image: stored.url,
      imageUrl: stored.url,
      metadata: {
        backend: "state",
        storageFile: stored.fileName,
      },
    });
  } catch (error) {
    console.error("PHOTO ROUTE ERROR:", error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unknown photo generation error",
      },
      { status: 500 }
    );
  }
}
