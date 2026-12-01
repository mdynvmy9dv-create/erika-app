import {fixtureGateway,fixtureUnitTest} from "./fixture-preview.ts";
import {companionRpc} from "./companion-storage.ts";
import {grok43Reservation,scheduledTextReservation,stagingGrok,supportedStagingText} from "./grok-staging.ts";
import process from "node:process";
import { fixtureGatewayAuth, supabaseFixtureHeaders, supabaseServerKey } from "./supabase-server.ts";
export const tasks = ["direct", "background", "social", "memory"] as const;
export type ModelTask = typeof tasks[number];
export type Selection = { provider: string; model: string };
export type Turn = { role: "system" | "assistant" | "user"; content: string };

type Provider = { base: string; key?: string; available: boolean };
function providers(): Record<string, Provider> {
  if (!fixtureUnitTest()) {
    const base = fixtureGateway();
    const key = supabaseServerKey();
    return {xai: {base: base + "/grok", key, available: !!base && !!key}};
  }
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
  if (!key || !fixtureGateway()) throw Error("Model settings database unavailable");
  return { url: fixtureGateway() + "/rest/v1/erika_model_routes", headers: {
    ...supabaseFixtureHeaders(key), "Content-Type": "application/json"
  }};
}
export async function selections() {
  const defaults = Object.fromEntries(tasks.map(task => [task, {provider:"xai", model:stagingGrok}])) as Record<ModelTask, Selection>;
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
export async function checkGrokCredential() {
  const {base,key}=providers().xai;
  if (!key) return {configured:false,available:false};
  try {
    const response=await fetch(base+"/models/"+stagingGrok,{
      headers:{Authorization:"Bearer "+key},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000),
    });
    return {configured:true,available:response.ok,status:response.status,model:stagingGrok};
  } catch {return {configured:true,available:false,model:stagingGrok};}
}

// Every workflow supplies app-owned context and receives plain text.
export class TextBudgetUnavailable extends Error {}
export async function generateTextWithUsage(task: ModelTask, messages: Turn[], maxTokens = 220, timeoutMs = 60000, allowed?: Selection, eventId?:string, json=false) {
  const routerStarted=Date.now();
  const selection = (await selections())[task];
  if (allowed && (allowed.provider !== selection.provider || allowed.model !== selection.model)) {
    throw Error("Selected model is outside the scheduler budget");
  }
  if (!fixtureUnitTest() && (!eventId || selection.provider !== "xai" || !supportedStagingText(selection))) {
    throw new TextBudgetUnavailable();
  }
  const provider = providers()[selection.provider];
  if (!provider.available) throw Error("The selected model provider is not configured");
  const limit = selection.provider === "openai" ? {max_completion_tokens:maxTokens} : {max_tokens:maxTokens};
  const grok = selection.provider==="xai" && selection.model===stagingGrok;
  if (grok && (new TextEncoder().encode(JSON.stringify(messages)).byteLength>13000 || maxTokens>500)) {
    throw Error("Text request exceeds the approved Grok context envelope.");
  }
  const estimated=grok && eventId ? grok43Reservation(messages,maxTokens) : undefined;
  if (eventId) {
    if (!supportedStagingText(selection)) throw new TextBudgetUnavailable();
    const reserved=estimated===undefined
      ? await companionRpc<boolean>("erika_reserve_budget",{event_id:eventId,amount:scheduledTextReservation(selection)})
      : await companionRpc<boolean>("erika_reserve_text",{event_id:eventId,amount_ticks:estimated});
    if (!reserved) throw new TextBudgetUnavailable();
  }
  const start=Date.now();
  const response = await fetch(provider.base.replace(/\/$/, "") + "/chat/completions", {
    method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(timeoutMs),
    headers:{"Content-Type":"application/json", ...(!fixtureUnitTest() && eventId && provider.key ? {...fixtureGatewayAuth(provider.key), "x-erika-fixture-reservation":eventId} : provider.key ? {Authorization:"Bearer " + provider.key} : {})},
    body:JSON.stringify({model:selection.model, messages, ...limit, ...(grok ? {reasoning_effort:"none",...(json ? {response_format:{type:"json_object"}} : {})} : {})}),
  });
  if (!response.ok) throw Error("The selected language model returned HTTP " + response.status);
  const payload=await response.json();
  const providerTiming = response.headers.get("X-Erika-Upstream-Provider-Ms");
  const upstreamProviderMs = providerTiming === null ? Date.now()-start : Number(providerTiming);
  const actual=payload.usage?.cost_in_usd_ticks;
  if (eventId && estimated!==undefined && Number.isSafeInteger(actual) && actual>=0) {
    if (actual>estimated) console.error("Grok text usage exceeded its reserved estimate");
    await companionRpc<boolean>("erika_settle_text",{event_id:eventId,actual_ticks:actual})
      .catch(()=>console.warn("Could not settle Grok text usage; the reservation remains held"));
  }
  const content=payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw Error("The selected model returned no text");
  const number=(value:unknown)=>typeof value==="number" && Number.isFinite(value) && value>=0 ? value : null;
  return {content, latencyMs:Date.now()-start, upstreamProviderMs, routerOverheadMs:Math.max(0,Date.now()-routerStarted-upstreamProviderMs), model:selection.model, usage:{
    input:number(payload.usage?.prompt_tokens), output:number(payload.usage?.completion_tokens),
    cached:number(payload.usage?.prompt_tokens_details?.cached_tokens),
    costTicks:number(payload.usage?.cost_in_usd_ticks),
  }};
}

export async function generateText(task:ModelTask,messages:Turn[],maxTokens=220,timeoutMs=60000,allowed?:Selection,eventId?:string,json=false) {
  return (await generateTextWithUsage(task,messages,maxTokens,timeoutMs,allowed,eventId,json)).content;
}
