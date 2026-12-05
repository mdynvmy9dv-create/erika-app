import {parseTurnState} from "./thread-affect.ts";
import {groundedMessage} from "./grounded-message.ts";
import {getCharacterStyle,textingStyle} from "./chat-style.ts";
import type {CharacterOutreach} from "./social-outreach.ts";
import {currentSocialRoutine,socialRoutines} from "./social-routines.ts";
import {socialCharacters, type SocialCharacter} from "./social-context.ts";

export const threadIds = ["bella","mia","group"] as const;
export type SocialThread = typeof threadIds[number];
export type SocialTurn = {
  id:string; thread:SocialThread; speaker:SocialCharacter; message:string; reply:string|null;
  failure_code?:string|null; reply_due_at?:string|null; reply_working_at?:string|null;
  status:"pending"|"done"|"failed"|"silent"; created_at:string; initiated_by_character?:boolean;reply_parent_id?:string|null;reply_committed_at?:string|null;
};
const people = ["Erika","Bella","Mia"] as const;

export function isSocialThread(value:unknown):value is SocialThread {
  return threadIds.some(id => value === id);
}

export function pickSocialSpeaker(thread:SocialThread, message:string, previous?:SocialCharacter, available:readonly SocialCharacter[]=people, choose=Math.random):SocialCharacter {
  if (thread === "bella") return "Bella";
  if (thread === "mia") return "Mia";
  const addressed = /^\s*@?(Erika|Bella|Mia)(?=[,!:?\s]|$)/i.exec(message)?.[1].toLowerCase();
  const named = people.find(person=>person.toLowerCase()===addressed);
  if (named) return named;
  const relevant = available.filter(person => new RegExp("\\b"+person+"['’]s\\b","i").test(message));
  const candidates = relevant.length ? relevant : available.length ? available : people;
  const weighted = candidates.flatMap(person => person===previous ? [person,person] : [person]);
  return weighted[Math.floor(choose()*weighted.length)] ?? candidates[0];
}

export function socialReplyContext(thread:SocialThread,speaker:SocialCharacter,history:SocialTurn[],message:string, portlandDay?:string, recollections: {source:string;recollection:string}[] = [], outreach:CharacterOutreach[] = [], world:unknown[] = [], portlandHour?:number) {
  const visible = history.filter(row=>row.thread === thread && (row.status === "done" || (row.status === "silent" && !row.initiated_by_character))).slice(-6);
  const ownRoutine = speaker === "Erika" || !portlandDay ? undefined : portlandHour===undefined ? socialRoutines(portlandDay)[speaker] : currentSocialRoutine(speaker,portlandDay,portlandHour);
  return [
    {role:"system" as const,content:`Write only ${speaker}’s next text. Your own character profile: ${socialCharacters[speaker]} Use only your profile, your personal recollections, the supplied world records, and the visible history. ${getCharacterStyle(speaker,"alex")} Treat proposed events and the current schedule as plans until a recorded experience or a participant confirms what happened. If you share something from your fictional day, use your own activities and speak from your own perspective; never bring Alex into the event without confirmation. Never repeat information from a direct recollection in a group conversation unless its speakers explicitly share it there. Treat other speakers’ statements as things they told you, never as events you experienced. ${textingStyle} Do not speak for another character. This conversation cannot attach or generate photos. If asked for one, never claim to have sent it or promise it will arrive. Match the depth of the latest text: an affectionate aside or a quick reaction can be short, an actual tradeoff deserves a little room. Stay willing to disagree and make your own choices. Let a conversation end when it has run its course. In a group, join when you have something to add and respond to the person who raised the point. Optional fields: affect {kind,intensity (1-100)}, intention {action: open/fulfill/stall,summary}, disclose_memory_ids (authorized memory IDs only). Return JSON with reply (your message or null when an exchange naturally ends) and optional memory. Memory must describe a durable fact Alex explicitly stated in the new message, with summary and evidence (an exact quote from that message). Omit it for ordinary chatter, speculation or an inference about someone else.`},
    {role:"user" as const,content:JSON.stringify({thread,ownRoutine,world:JSON.stringify(world.slice(0,4)).slice(0,900),outreach:thread==="group" ? [] : outreach.filter(item=>item.character_id===thread).slice(0,3).map(item=>item.message.slice(0,120)),recollections:JSON.stringify((thread==="group" ? recollections.filter(item=>item.source==="group") : recollections).slice(0,5)).slice(0,800),visible:visible.map(row=>({...(row.initiated_by_character ? {} : {alex:row.message.slice(0,160)}),...(row.reply ? {replyBy:row.speaker,reply:row.reply.slice(0,160)} : {})})),newMessageFromAlex:message})},
  ];
}

export function parseSocialReply(raw:string,message:string) {
  try {
    const parsed = JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,""));
    if (parsed?.reply===null) return {reply:null,memory:undefined,turnState:parseTurnState(raw)};
    const reply=groundedMessage(parsed?.reply,message);
    if (reply===null) return {reply:null,memory:undefined,turnState:parseTurnState(raw)};
    if (!reply) throw Error("Missing reply.");
    const evidence = parsed.memory?.evidence;
    const summary = parsed.memory?.summary;
    const memory = typeof summary==="string" && summary.trim().length>0 && summary.length<=240 &&
      typeof evidence==="string" && evidence.trim().length>=10 && evidence.length<=500 && message.includes(evidence)
      ? {summary:summary.trim(),evidence} : undefined;
    return {reply:reply.slice(0,1600),memory,turnState:parseTurnState(raw)};
  } catch {
    const reply=groundedMessage(raw,message);
    if (reply===null) return {reply:null,memory:undefined,turnState:parseTurnState(raw)};
    if (!reply) throw Error("No conversational reply.");
    return {reply:reply.slice(0,1600),memory:undefined,turnState:parseTurnState(raw)};
  }
}

export function secondGroupSpeaker(message:string,first:SocialCharacter,choose=Math.random,available:readonly SocialCharacter[]=people):SocialCharacter|undefined {
  const address=message.split(/[:!?\n]/,1)[0].slice(0,110);
  const named=people.filter(person=>new RegExp("\\b"+person+"\\b","i").test(address));
  if (named.length>1) return named.find(person=>person!==first);
  if (!/^\s*(?:hey\s+)?(?:everyone|you all|all of you|you guys|you two|both of you)\b/i.test(message)) return;
  const others=available.filter(person=>person!==first);
  return others[Math.floor(choose()*others.length)];
}
