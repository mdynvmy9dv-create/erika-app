import {companionDb} from "./companion-storage.ts";
import type {SocialThread} from "./social-threads.ts";

export async function conversationRevision(thread:SocialThread|"erika"|"life") {
  const [row]=await companionDb<{version:number}[]>("erika_conversation_revisions?thread=eq."+thread+"&select=version");
  if (!Number.isSafeInteger(row?.version)) throw Error("Conversation revision unavailable.");
  return row.version;
}

export async function optionalContext<T>(name:string,load:()=>Promise<T>,fallback:T):Promise<T> {
  try {return await load();}
  catch {console.warn("optional_context_unavailable",JSON.stringify({slice:name}));return fallback;}
}
