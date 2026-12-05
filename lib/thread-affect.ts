import {companionRpc} from "./companion-storage.ts";
import {isThreadMember,type Participant} from "./conversation-audience.ts";

export async function threadAffect(thread:string,actor:Participant,target:Participant) {
  if (actor===target || !isThreadMember(thread,actor) || !isThreadMember(thread,target)) return "";
  const parameters={scope:thread,actor,target};
  const [emotions,intentions]=await Promise.all([
    companionRpc<{emotion:string;intensity:number}[]>("erika_read_thread_emotions",parameters),
    companionRpc<{kind:string;state:string}[]>("erika_read_thread_intentions",parameters),
  ]);
  const active=intentions.filter(item=>item.state==="active");
  if (!emotions.length && !active.length) return "";
  const voice={erika:"understated warmth",bella:"direct and candid",mia:"brief and spontaneous",alex:"natural"};
  return "Use "+voice[actor]+". Treat this thread's emotional state as optional tone context. An active want or need is unresolved; ask before assuming what it is. Respect schedules and never disclose private facts. "+
    JSON.stringify({emotions,intentions:active});
}

export function parseTurnState(raw:string) {
  let packet:unknown;
  try { packet=JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,"")); } catch { return null; }
  if(!packet || typeof packet!=="object") return null;
  const {affect,intention,disclose_memory_ids}=packet as {
    affect?:{kind?:unknown;intensity?:unknown};
    intention?:{action?:unknown;summary?:unknown};
    disclose_memory_ids?:unknown;
  };
  return {
    affect:typeof affect?.kind==="string" && ["jealousy","anger","happiness","love","frustration","hurt","warmth"].includes(affect.kind)
      && typeof affect.intensity==="number" && Number.isInteger(affect.intensity) && affect.intensity>=1 && affect.intensity<=100
      ? {kind:affect.kind,intensity:affect.intensity}:null,
    intention:typeof intention?.action==="string" && ["open","fulfill","stall"].includes(intention.action)
      && (intention.action!=="open" || (typeof intention.summary==="string" && intention.summary.trim().length>0 && intention.summary.length<=240))
      ? {action:intention.action,summary:typeof intention.summary==="string"?intention.summary.trim().slice(0,240):undefined}:null,
    disclose_memory_ids:Array.isArray(disclose_memory_ids) ? [...new Set(disclose_memory_ids.filter(
      id=>typeof id==="string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))].slice(0,3):[],
  };
}
