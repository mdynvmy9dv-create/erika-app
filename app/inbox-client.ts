import type {InboxRow,InboxThread} from "@/lib/inbox";

export async function updateInbox(thread:InboxThread, changes:{seen?:number;unread?:boolean;pinned?:boolean;muted?:boolean}) {
  const response=await fetch("/api/inbox",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({thread,...changes})});
  if (!response.ok) throw Error("Conversation preference could not be saved.");
  return (await response.json()).row as InboxRow;
}
