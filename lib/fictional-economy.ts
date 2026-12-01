import {companionRpc} from "./companion-storage.ts";
import {grokTextContextBytes,type Turn} from "./model-router.ts";
import type {WorldEntry} from "./shared-world.ts";
import type {FictionalCharacter} from "./fictional-economy-model.ts";
type SpendingSignal = "available" | "tight" | null;
export const fictionalContextBytes = 240;
export const fictionalReadTimeoutMs = 250;

export async function fictionalAffordability(person:FictionalCharacter,entry:WorldEntry) {
  try {
    return await companionRpc<"affordable"|"unaffordable"|"unknown">("erika_fictional_affordability",
      {person,plan_id:entry.id,starts:entry.starts_at},AbortSignal.timeout(fictionalReadTimeoutMs));
  } catch {
    console.warn("fictional_affordability_unavailable");
    return "unknown" as const;
  }
}

export async function fictionalSpendingSignal(person:FictionalCharacter, scope:"private"|"group", message:string):Promise<SpendingSignal> {
  if (scope!=="private" || !/\b(?:afford|budget|costs?|pay(?:ing|ment)?|spend(?:ing)?|prices?|expensive|cash|cheaper|save up|split the bill|tickets?)\b/i.test(message))
    return null;
  try {
    const value = await companionRpc<SpendingSignal>("erika_fictional_spending_signal",{person},
      AbortSignal.timeout(fictionalReadTimeoutMs));
    return value==="tight" || value==="available" ? value : null;
  } catch {
    console.warn("fictional_spending_context_unavailable");
    return null;
  }
}

export function withFictionalSpending(messages:Turn[],signal:SpendingSignal):Turn[] {
  if (!signal || messages[0]?.role!=="system") return messages;
  const note = "\nYour fictional discretionary budget is "+signal+
    ". Use this privately when discussing feasibility. Do not disclose account details or claim anyone paid, bought, or gifted something without evidence.";
  if (new TextEncoder().encode(note).length>fictionalContextBytes) return messages;
  const updated = [{...messages[0],content:messages[0].content+note},...messages.slice(1)];
  return new TextEncoder().encode(JSON.stringify(updated)).length<=grokTextContextBytes ? updated : messages;
}
