import {companionDb} from "./companion-storage.ts";
import type {SocialTurn} from "./social-threads.ts";

export const memoryCharacters = ["erika","bella","mia"] as const;
export type MemoryCharacter = typeof memoryCharacters[number];
type MemorySource = "direct"|"group"|"experience"|"social"|"voice";
type Memory = {character_id:MemoryCharacter;source_type:MemorySource;source_key:string;fingerprint:string;recollection:string};

function sourceMemory(character_id:MemoryCharacter,source_type:MemorySource,source_key:string,recollection:string):Memory {
  return {character_id,source_type,source_key,fingerprint:"recollection",recollection:recollection.slice(0,1200)};
}

export function memoriesFromTurn(turn:SocialTurn):Memory[] {
  if (turn.status!=="done" || !turn.reply) return [];
  const listeners = turn.thread==="group" ? memoryCharacters : [turn.thread];
  return listeners.map(character => sourceMemory(character,turn.thread==="group" ? "group" : "direct",turn.id,
    `${turn.initiated_by_character ? "" : "Alex said: "+turn.message.slice(0,540)+". "}${turn.speaker} said: ${turn.reply?.slice(0,540)}`));
}

export function memoriesFromExplicitFact(turn:SocialTurn,fact:{summary:string;evidence:string}) {
  if (turn.status!=="done" || turn.initiated_by_character || !turn.message.includes(fact.evidence)) return [];
  const listeners = turn.thread==="group" ? memoryCharacters : [turn.thread];
  return listeners.map(character=>({
    ...sourceMemory(character,turn.thread==="group" ? "group" : "direct",turn.id,
      `Alex stated: ${fact.evidence} (topic summary: ${fact.summary}).`),
    fingerprint:"explicit-fact",
  }));
}

export function memoriesFromExperience(character:MemoryCharacter,day:string,summary:string) {
  return [sourceMemory(character,"experience",day,summary)];
}

export function memoriesFromSharedExchange(day:string,turns:{speaker:string;text:string}[]) {
  const participants = new Set(turns.map(turn=>turn.speaker.toLowerCase()));
  const summary = turns.map(turn=>`${turn.speaker} said: ${turn.text.slice(0,180)}`).join("\n");
  return memoryCharacters.filter(character=>participants.has(character)).map(character=>sourceMemory(character,"social",day,summary));
}

export async function recordCharacterMemories(entries:Memory[]) {
  if (entries.length) await companionDb("erika_character_memories?on_conflict=character_id,source_type,source_key,fingerprint",{
    method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify(entries),
  });
}

const routineWords=new Set(["alex","said","stated","summary","topic","about","again","what","when","your","that","this","remember","were","have"]);
const words = (value:string) => new Set((value.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? []).filter(word=>!routineWords.has(word)));
export function rankCharacterMemories(rows:Memory[],character:MemoryCharacter,query:string,limit=5) {
  const terms = words(query);
  const unique = new Map<string,{memory:Memory;score:number}>();
  for (const memory of rows.filter(row=>row.character_id===character)) {
    const exact = memory.recollection.trim().toLowerCase().replace(/\s+/g," ");
    const topic = memory.fingerprint==="explicit-fact" ? exact.match(/\(topic summary: (.+)\)\.$/)?.[1] : undefined;
    const key = topic ? "fact:"+topic.replace(/[^a-z0-9 ]/g,"").trim() : exact;
    if (!unique.has(key)) unique.set(key,{memory,score:[...words(exact)].filter(word=>terms.has(word)).length});
  }
  const broadRecall=/\b(?:remember|recall|reminisce|looking back|what happened|what did (?:we|i|you) (?:do|say))\b/i.test(query);
  return [...unique.values()].filter(({score})=>score>0 || broadRecall).sort((a,b)=>b.score-a.score).slice(0,limit).map(({memory})=>({
    source:memory.source_type, recollection:memory.recollection.slice(0,620),
  }));
}

export async function recallCharacter(character:MemoryCharacter,query:string, sharedOnly=false) {
  const sources = sharedOnly ? "&source_type=eq.group" : "";
  const path="erika_character_memories?character_id=eq."+character+sources+"&superseded_at=is.null&select=character_id,source_type,source_key,fingerprint,recollection&order=created_at.desc";
  const recent=await companionDb<Memory[]>(path+"&limit=80");
  if (!/\b(remember|recall|favorite|favourite|what was my)\b/i.test(query)) return rankCharacterMemories(recent,character,query);
  const terms=[...words(query)].filter(term=>/^[a-z]{4,32}$/.test(term)).slice(0,3);
  if (!terms.length) return rankCharacterMemories(recent,character,query);
  // Search older private evidence only when the recent window lacks all requested terms.
  const isEvidence=(row:Memory)=>!/^Alex said: (?:what|when|where|which|who|how|do you|can you)\b.*\?$/i.test(row.recollection);
  const evidence=recent.filter(isEvidence);
  const matches=(row:Memory)=>terms.every(term=>words(row.recollection).has(term));
  if(evidence.some(matches)) return rankCharacterMemories(evidence,character,query);
  try {
    const filter=terms.map(term=>"recollection.ilike.*"+term+"*").join(",");
    const older=await companionDb<Memory[]>(path+"&and=("+filter+")&limit=12");
    return rankCharacterMemories([...older.filter(isEvidence),...evidence],character,query);
  } catch {
    return rankCharacterMemories(evidence,character,query);
  }
}
