import {companionDb} from "../../../lib/companion-storage.ts";
import {weightUrl} from "./erika-weights.ts";
const endpoint = "fal-ai/flux-lora";
const stagingUrl = "https://mvkpgxqpcwsrdiqywohk.supabase.co";
type Env = (name: string) => string | undefined;

export function imageProvider(read: Env, predictionId?: string | null, character?: string) {
  if (predictionId) return predictionId.startsWith("fal:") ? "fal" : "replicate";
  const override = character === "erika" ? read("IMAGE_PROVIDER_ERIKA")?.trim() : undefined;
  const selected = override || read("IMAGE_PROVIDER")?.trim() || "replicate";
  if (selected === "replicate") return selected;
  if (selected === "fal" && read("SUPABASE_URL")?.replace(/\/$/, "") === stagingUrl) return selected;
  throw Error("Invalid staging image provider.");
}

// Explicit worker secrets take precedence. Existing prediction IDs always retain their queue.
export async function pilotEnv(read: Env, character: string, predictionId?: string | null) {
  if (predictionId || character !== "erika" || read("SUPABASE_URL")?.replace(/\/$/, "") !== stagingUrl) return read;
  const explicit = read("IMAGE_PROVIDER_ERIKA")?.trim() || read("IMAGE_PROVIDER")?.trim();
  if (explicit && (explicit !== "fal" || read("FAL_LORA_ERIKA_URL"))) return read;
  const [pilot] = await companionDb<{archive_locator:string;enabled:boolean}[]>(
    "erika_weight_pilot?id=eq.true&select=archive_locator,enabled");
  if (!pilot?.enabled) return read;
  return (name: string) => {
    if (name === "IMAGE_PROVIDER_ERIKA") return explicit || "fal";
    if (name === "FAL_LORA_ERIKA_URL") return read(name) || weightUrl(pilot.archive_locator);
    return read(name);
  };
}

export function falIdentity(read: Env, character: string, defaultScale: unknown) {
  const key = read("FAL_KEY")?.trim();
  if (!key) throw Error("Missing fal credentials.");
  const prefix = "FAL_LORA_" + character.toUpperCase();
  const path = read(prefix + "_URL");
  const url = path && new URL(path);
  if (!url || url.protocol !== "https:" || url.username || url.password) throw Error("Missing character LoRA.");
  const scale = Number(read(prefix + "_SCALE")?.trim() || (defaultScale ?? 1));
  if (!Number.isFinite(scale) || scale < 0 || scale > 4) throw Error("Invalid character LoRA scale.");
  return {path: url.href, scale};
}

export function falInput(prompt: string, identity: {path: string; scale: number}, disableChecker: boolean) {
  return {prompt, loras: [identity], image_size: {width: 576, height: 1024}, enable_safety_checker: !disableChecker};
}

async function falQueue() {
  const {createFalClient} = await import("npm:@fal-ai/client@1.11.0");
  const credentials = Deno.env.get("FAL_KEY");
  if (!credentials) throw Error("Missing fal credentials.");
  // One client per operation. An ambiguous submission must never issue another paid POST.
  let posted = false;
  return createFalClient({credentials, fetch: (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method?.toUpperCase() === "POST") {
      if (posted) throw Error("Submission already attempted.");
      posted = true;
    }
    return fetch(url, {...init, redirect: "error"});
  }}).queue;
}

export async function submitFal(input: ReturnType<typeof falInput>, queueFactory = falQueue) {
  const queue = await queueFactory();
  const result = await queue.submit(endpoint, {input, abortSignal: AbortSignal.timeout(15000)});
  if (typeof result.request_id !== "string" || !/^[a-z0-9-]{1,128}$/i.test(result.request_id)) throw Error("Invalid fal request ID.");
  return "fal:" + result.request_id;
}

export async function pollFal(id: string, queueFactory = falQueue) {
  if (!/^fal:[a-z0-9-]{1,128}$/i.test(id)) throw Error("Invalid fal request ID.");
  const options = {requestId: id.slice(4), abortSignal: AbortSignal.timeout(10000)};
  try {
    const queue = await queueFactory();
    const state = await queue.status(endpoint, options);
    if (state.status !== "COMPLETED") return Response.json({status:"processing"});
    const result = await queue.result(endpoint, options);
    const output = result.data.images?.[0]?.url;
    return Response.json(output ? {status:"succeeded",output} : {status:"failed"});
  } catch (error) {
    const code = (error as {status?:number})?.status;
    if (code === 404) return new Response(null, {status:404});
    if (code && code >= 400 && code < 500 && code !== 429 && code !== 408) return Response.json({status:"failed"});
    return new Response(null, {status:503});
  }
}
