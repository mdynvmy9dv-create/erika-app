import {companionRpc} from "@/lib/companion-storage";
import {inboxRows,inboxThread,type InboxRow} from "@/lib/inbox";
import {requireOwner} from "@/lib/owner-auth";

const headers={"Cache-Control":"private, no-store"};

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  try {return Response.json({rows:await inboxRows()},{headers});}
  catch {return Response.json({error:"Inbox unavailable."},{status:503,headers});}
}

export async function PATCH(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  const input=await request.json().catch(()=>null);
  if (!inboxThread(input?.thread) ||
      (input.seen!==undefined && (!Number.isInteger(input.seen) || input.seen<0 || input.seen>2147483647)) ||
      ["pinned","muted","unread"].some(key=>input[key]!==undefined && typeof input[key]!=="boolean")) {
    return Response.json({error:"Invalid conversation update."},{status:400,headers});
  }
  try {
    const [row]=await companionRpc<InboxRow[]>("erika_update_inbox",{
      conversation:input.thread,seen:input.seen??null,manual_unread:input.unread??null,
      pin:input.pinned??null,mute:input.muted??null,
    });
    return Response.json({row},{headers});
  } catch {return Response.json({error:"Conversation preference could not be saved."},{status:503,headers});}
}
