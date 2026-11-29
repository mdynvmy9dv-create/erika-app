import { erikaPhotoPrediction } from "../../../lib/erika-photo";
import { requireOwner } from "../../../lib/owner-auth";

export const runtime = "nodejs";
export const maxDuration = 120;

import {
  compilePhotoPromptFromState,
  loadOrResetState,
  saveState,
} from "../../../lib/erika";

const REPLICATE_API_TOKEN = process.env.REPLICATE_API_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const BUCKET = "erika-photos";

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

async function generateErikaPhoto(prompt: string) {
  const response = await fetch(PREDICTIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REPLICATE_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(erikaPhotoPrediction(prompt)),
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

  const imageResponse = await fetch(sourceUrl);
  if (!imageResponse.ok) throw new Error("Could not download generated image");

  const imageBytes = await imageResponse.arrayBuffer();
  const contentType = imageResponse.headers.get("content-type") || "image/jpeg";

  let extension = "jpg";
  if (contentType.includes("png")) extension = "png";
  if (contentType.includes("webp")) extension = "webp";

  const fileName = `erika-${Date.now()}-${crypto.randomUUID()}.${extension}`;

  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${fileName}`,
    {
      method: "POST",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": contentType,
        "x-upsert": "false",
      },
      body: imageBytes,
    }
  );

  if (!response.ok) {
    throw new Error("Generated photo could not be saved to storage");
  }

  return {
    fileName,
    publicUrl: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${fileName}`,
  };
}

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;

  try {
    if (!REPLICATE_API_TOKEN) {
      return Response.json(
        { error: "Missing REPLICATE_API_TOKEN" },
        { status: 500 }
      );
    }

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return Response.json({ error: "Photo storage is not configured" }, { status: 503 });
    }

    let body: { prompt?: unknown; photo_prompt?: unknown; photoPrompt?: unknown } | null;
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

    const state = await loadOrResetState();
    const prompt =
      typeof rawPrompt === "string" && rawPrompt.trim()
        ? rawPrompt.trim()
        : compilePhotoPromptFromState(state);

    const imageUrl = await generateErikaPhoto(prompt);
    const stored = await saveImage(imageUrl);

    state.last_photo_url = stored.publicUrl;
    await saveState(state);

    return Response.json({
      type: "photo",
      image: stored.publicUrl,
      imageUrl: stored.publicUrl,
      metadata: {
        backend: "state",
        outfit: prompt,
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
