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
