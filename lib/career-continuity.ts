import {companionRpc} from "./companion-storage.ts";
import {grokTextContextBytes,type Turn} from "./model-router.ts";
import type {FictionalCharacter} from "./fictional-economy-model.ts";

export type CareerMilestone = {id:string;line:string};
export const careerReadTimeoutMs=200;
export const careerPromptBytes=320;
const bytes=(value:string)=>new TextEncoder().encode(value).length;

export async function readCareerMilestone(person:FictionalCharacter,scope:"private"|"group"):Promise<CareerMilestone|null> {
  if(scope!=="private") return null;
  try {
    const row=await companionRpc<CareerMilestone|null>("erika_recent_career_milestone",{person},AbortSignal.timeout(careerReadTimeoutMs));
    return row && typeof row.line==="string" && typeof row.id==="string" ? row : null;
  } catch {
    console.warn("career_milestone_unavailable");
    return null;
  }
}

export function withCareerMilestone(turns:Turn[],milestone:CareerMilestone|null):Turn[] {
  if(!milestone || turns[0]?.role!=="system") return turns;
  const note="\nRecent work news. Share once if it naturally fits this private conversation. If you share it, include this exact sentence once: "+JSON.stringify(milestone.line);
  if(bytes(note)>careerPromptBytes) return turns;
  const draft=[{...turns[0],content:turns[0].content+note},...turns.slice(1)];
  return bytes(JSON.stringify(draft))<=grokTextContextBytes ? draft : turns;
}

export const mentionedCareerMilestone=(reply:string|null,milestone:CareerMilestone|null) =>
  milestone && reply?.includes(milestone.line) ? milestone.id : null;

export const settleWeeklyPay=()=>companionRpc<number>("erika_settle_weekly_pay",{});
