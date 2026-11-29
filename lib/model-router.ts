import process from "node:process";
import { supabaseAuthHeaders, supabaseServerKey } from "./supabase-server.ts";
export const tasks = ["direct", "background", "social", "memory"] as const;
export type ModelTask = typeof tasks[number];
export type Selection = { provider: string; model: string };
export type Turn = { role: "system" | "assistant" | "user"; content: string };

type Provider = { base: string; key?: string; available: boolean };
function providers(): Record<string, Provider> {
  return {
    xai: { base: "https://api.x.ai/v1", key: process.env.XAI_API_KEY, available: !!process.env.XAI_API_KEY },
    openai: { base: "https://api.openai.com/v1", key: process.env.OPENAI_API_KEY, available: !!process.env.OPENAI_API_KEY },
    hosted: { base: process.env.HOSTED_LLM_BASE_URL || "", key: process.env.HOSTED_LLM_API_KEY, available: !!process.env.HOSTED_LLM_BASE_URL },
    self_hosted: { base: process.env.SELF_HOSTED_LLM_BASE_URL || "", key: process.env.SELF_HOSTED_LLM_API_KEY, available: !!process.env.SELF_HOSTED_LLM_BASE_URL },
  };
}
export function providerOptions() {
  return Object.entries(providers()).map(([id, value]) => ({ id, available: value.available }));
}
export function validSelection(value: unknown): value is Selection {
  if (!value || typeof value !== "object") return false;
  const {provider, model} = value as Selection;
  return Object.hasOwn(providers(), provider) && typeof model === "string" && !!model.trim() && model.length <= 200;
}
function database() {
  const key = supabaseServerKey();
  if (!key || !process.env.SUPABASE_URL) throw Error("Model settings database unavailable");
  return { url: process.env.SUPABASE_URL + "/rest/v1/erika_model_routes", headers: {
    ...supabaseAuthHeaders(key), "Content-Type": "application/json"
  }};
}
export async function selections() {
  const defaults = Object.fromEntries(tasks.map(task => [task, {provider:"xai", model:"grok-4-fast"}])) as Record<ModelTask, Selection>;
  const db = database();
  const response = await fetch(db.url + "?select=task,provider,model", {headers:db.headers, cache:"no-store"});
  if (response.status === 404 && (await response.json()).code === "PGRST205") return defaults;
  if (!response.ok) throw Error("Could not load model settings");
  for (const row of await response.json()) {
    const task = row.task as ModelTask;
    if (!tasks.includes(row.task) || !validSelection(row)) throw Error("Invalid stored model selection");
    defaults[task] = {provider:row.provider, model:row.model};
  }
  return defaults;
}
export async function saveSelection(task: ModelTask, selection: Selection) {
  const db = database();
  const response = await fetch(db.url + "?on_conflict=task", {method:"POST", headers:{...db.headers, Prefer:"resolution=merge-duplicates"}, body:JSON.stringify({task, provider:selection.provider, model:selection.model.trim()})});
  if (!response.ok) throw Error("Could not save model settings. Check the model routes migration.");
}
// Every workflow supplies app-owned context and receives plain text.
export async function generateText(task: ModelTask, messages: Turn[], maxTokens = 220, timeoutMs = 60000, allowed?: Selection) {
  const selection = (await selections())[task];
  if (allowed && (allowed.provider !== selection.provider || allowed.model !== selection.model)) {
    throw Error("Selected model is outside the scheduler budget");
  }
  const provider = providers()[selection.provider];
  if (!provider.available) throw Error("The selected model provider is not configured");
  const limit = selection.provider === "openai" ? {max_completion_tokens:maxTokens} : {max_tokens:maxTokens};
  const response = await fetch(provider.base.replace(/\/$/, "") + "/chat/completions", {
    method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(timeoutMs),
    headers:{"Content-Type":"application/json", ...(provider.key ? {Authorization:"Bearer " + provider.key} : {})},
    body:JSON.stringify({model:selection.model, messages, ...limit}),
  });
  if (!response.ok) throw Error("The selected language model returned HTTP " + response.status);
  const content = (await response.json()).choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw Error("The selected model returned no text");
  return content;
}
