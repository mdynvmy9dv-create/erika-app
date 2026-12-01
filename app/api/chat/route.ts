import {requireOwner} from "@/lib/owner-auth";
import {looksLikePhotoRequest} from "@/lib/erika";
import {resolveDirectReply} from "@/lib/direct-reply-worker";

export const runtime="nodejs";
export const maxDuration=60;
type ChatMessage = {
  role?: string;
  content?: string;
  text?: string;
};

function getUserText(body: any): string {
  if (typeof body?.message === "string" && body.message.trim()) {
    return body.message.trim();
  }

  if (typeof body?.text === "string" && body.text.trim()) {
    return body.text.trim();
  }

  if (Array.isArray(body?.messages)) {
    const userMessages = body.messages.filter(
      (m: ChatMessage) => m?.role === "user"
    );
    const last = userMessages[userMessages.length - 1];

    if (last) {
      if (typeof last.content === "string" && last.content.trim()) {
        return last.content.trim();
      }
      if (typeof last.text === "string" && last.text.trim()) {
        return last.text.trim();
      }
    }
  }

  return "";
}


export async function POST(req:Request) {
  const denied=requireOwner(req);
  if (denied) return denied;
  const body=await req.json().catch(()=>null);
  const text=getUserText(body);
  if (!text || text.length>1600) return Response.json({error:"Enter a message up to 1,600 characters."},{status:400});
  if (looksLikePhotoRequest(text)) return Response.json({type:"photo",photo_request:text});
  if (typeof body?.requestId!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.requestId))
    return Response.json({error:"Invalid message ID."},{status:400});
  const started=performance.now();
  try {
    const result=await resolveDirectReply(body.requestId);
    return Response.json(result,{status:result.type==="deferred"?202:result.type==="error"?(result.code==="budget_or_duplicate"?409:503):200,
      headers:{"Server-Timing":"reply;dur="+Math.round(performance.now()-started)}});
  } catch {
    return Response.json({error:"Your message is saved. Reply processing is temporarily unavailable."},{status:503});
  }
}
