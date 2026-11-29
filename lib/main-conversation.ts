import {companionDb} from "./companion-storage.ts";
import {displayableChatText} from "./chat-text.ts";

type StoredText={role:string;text:string|null};
export type MainTurn={role:"user"|"assistant";content:string};

export function mainTranscript(rows:StoredText[]):MainTurn[] {
  return [...rows].reverse().flatMap((row):MainTurn[]=>{
    if (row.role!=="assistant" && row.role!=="user") return [];
    const content=row.role==="assistant" ? displayableChatText(row.text) : row.text?.trim();
    return content ? [{role:row.role,content}] : [];
  });
}

export async function readMainTranscript() {
  const rows=await companionDb<StoredText[]>(
    "messages?conversation_id=eq.main&type=eq.text&select=role,text&order=created_at.desc,id.desc&limit=16");
  return mainTranscript(rows);
}

export function formatMainTranscript(turns:MainTurn[],maxPerMessage=420) {
  return turns.map(turn=>`${turn.role==="user" ? "Alex" : "Erika"}: ${turn.content.slice(0,maxPerMessage)}`).join("\n");
}
