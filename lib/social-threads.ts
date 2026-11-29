import {socialRoutines} from "./social-routines.ts";
import {socialCharacters, type SocialCharacter} from "./social-context.ts";

export const threadIds = ["bella","mia","group"] as const;
export type SocialThread = typeof threadIds[number];
export type SocialTurn = {
  id:string; thread:SocialThread; speaker:SocialCharacter; message:string; reply:string|null;
  status:"pending"|"done"|"failed"; created_at:string;
};
const people = ["Erika","Bella","Mia"] as const;

export function isSocialThread(value:unknown):value is SocialThread {
  return threadIds.some(id => value === id);
}

export function pickSocialSpeaker(thread:SocialThread, message:string, previous?:SocialCharacter):SocialCharacter {
  if (thread === "bella") return "Bella";
  if (thread === "mia") return "Mia";
  const addressed = /^\s*@?(Erika|Bella|Mia)(?=[,!:?\s]|$)/i.exec(message)?.[1].toLowerCase();
  return people.find(person=>person.toLowerCase()===addressed) ?? people[(previous ? people.indexOf(previous)+1 : 0)%people.length];
}

export function socialReplyContext(thread:SocialThread,speaker:SocialCharacter,history:SocialTurn[],message:string, portlandDay?:string, recollections: {source:string;recollection:string}[] = []) {
  const visible = history.filter(row=>row.thread === thread && row.status === "done").slice(-8);
  const ownRoutine = speaker === "Erika" || !portlandDay ? undefined : socialRoutines(portlandDay)[speaker];
  return [
    {role:"system" as const,content:`Write only ${speaker}’s next text. Your own character profile: ${socialCharacters[speaker]} Use only your profile, your personal recollections, and the visible history. Never repeat information from a direct recollection in a group conversation unless its speakers explicitly share it there. Treat other speakers’ statements as things they told you, never as events you experienced. Ask if you lack a detail. Do not speak for another character. Keep it natural and allow very short replies.`},
    {role:"user" as const,content:JSON.stringify({thread,ownRoutine,recollections:thread==="group" ? recollections.filter(item=>item.source==="group" || item.source==="social") : recollections,visible:visible.map(row=>({alex:row.message.slice(0,500),replyBy:row.speaker,reply:row.reply?.slice(0,500)})),newMessageFromAlex:message})},
  ];
}
