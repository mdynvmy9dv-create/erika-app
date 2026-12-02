import {portlandTime} from "@/lib/life-schedule";
import {needsArchive} from "@/lib/photography/composer";
import {resolveArchivedPhoto} from "@/lib/photography/archive";
import {personalPhotoQuery} from "@/lib/photo-assessment";
import {readCharacterSnapshot} from "@/lib/character-scene";
import {phonePhotoPrompt,resolvePhotoPlan,type PhotoMoment} from "@/lib/phone-photography";
import {looksLikePhotoRequest} from "@/lib/photo-request-intent";
import {activeCharacterPhoto} from "@/lib/character-photo-identity";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {requireOwner} from "@/lib/owner-auth";
import {isPhotoThread,recentRequestedPhotos,requestedPhotoFields,requestedPhotoTable,type RequestedPhoto} from "@/lib/requested-photos";

export async function POST(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview") return new Response(null,{status:404});
  const input=await request.json().catch(()=>null);
  const {id,thread,approve}=input ?? {};
  const camera=input?.source==="camera";
  if (camera && (process.env.SUPABASE_URL?.replace(/\/$/,"")!=="https://mvkpgxqpcwsrdiqywohk.supabase.co" || approve!==true))
    return Response.json({error:"Confirm a staging Camera request."},{status:400});
  const message=typeof input?.message==="string" ? input.message.trim() : "";
  if (!isPhotoThread(thread) || (approve!==true && approve!==undefined) || typeof id!=="string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || !message || message.length>1200) {
    return Response.json({error:"Confirm a valid photo request."},{status:400});
  }
  try {
    if (approve!==true) {
      const [policy]=await companionDb<{auto_requested_photos:boolean}[]>("erika_delivery_settings?id=eq.1&select=auto_requested_photos");
      if (!policy?.auto_requested_photos || !looksLikePhotoRequest(message)) {
        return Response.json({error:"Photo confirmation required.",code:"photo_confirmation"},{status:428});
      }
    }
    const lookup=requestedPhotoTable+"?id=eq."+id+"&thread=eq."+thread+(camera ? "&origin=eq.camera" : "&origin=eq.requested")+"&select="+requestedPhotoFields;
    const [previous]=await companionDb<RequestedPhoto[]>(lookup);
    if (previous) return previous.request_text===message ? Response.json(previous)
      : Response.json({error:"Photo request ID is already in use."},{status:409});
    if (!await activeCharacterPhoto(thread)) return Response.json({error:"This character’s photo model is unavailable."},{status:409});
    const snapshot=await readCharacterSnapshot(thread);
    const moment:PhotoMoment={request:message,hour:portlandTime(new Date()).hour,activity:snapshot.activity,location:snapshot.location,outfit:snapshot.clothing};
    let disposition={},reply="";
    let prompt="Saved photo lookup.";
    if (needsArchive(moment)) {
      const archive=await resolveArchivedPhoto(thread,id,moment);
      disposition=archive.image ? {status:"done",image_path:archive.image,delivered_at:new Date().toISOString()} :
        {status:"failed",failure_code:"authorization"};
      reply=archive.reply;
    } else {
      prompt=phonePhotoPrompt(moment,resolvePhotoPlan(thread,moment));
    }
    const [row]=await companionDb<RequestedPhoto[]>(requestedPhotoTable+"?on_conflict=id&select="+requestedPhotoFields,{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
      body:JSON.stringify({id,thread,request_text:message,prompt,capture_context:{...moment,...(reply ? {reply} : {})},...disposition,...(camera ? {origin:"camera"} : {})}),
    });
    if (row) return Response.json(row,{status:202});
    const [existing]=await companionDb<RequestedPhoto[]>(lookup);
    if (!existing || existing.request_text!==message) return Response.json({error:"Photo request ID is already in use."},{status:409});
    return Response.json(existing,{status:200});
  } catch {
    return Response.json({error:"Photo request unavailable."},{status:503});
  }
}

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview") return new Response(null,{status:404});
  try {
    const query=new URL(request.url).searchParams;
    const thread=query.get("thread");
    if (query.get("source")==="camera") {
      const photos=await companionDb<RequestedPhoto[]>(requestedPhotoTable+"?origin=eq.camera&select="+requestedPhotoFields+"&order=created_at.desc&limit=25");
      return Response.json({photos},{headers:{"Cache-Control":"private, no-store"}});
    }
    if (thread!==null) {
      if (!isPhotoThread(thread)) return Response.json({error:"Unknown conversation."},{status:400});
      return Response.json({photos:await recentRequestedPhotos(thread)},{headers:{"Cache-Control":"private, no-store"}});
    }
    const photos=await companionDb<Pick<RequestedPhoto,"id"|"thread"|"image_path"|"delivered_at"|"origin">[]>(
      requestedPhotoTable+"?status=eq.done&select=id,thread,image_path,delivered_at,origin&order=delivered_at.desc&limit=100"+
      (process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co" ? personalPhotoQuery : ""));
    return Response.json({photos},{headers:{"Cache-Control":"private, no-store"}});
  } catch {return Response.json({error:"Conversation photos unavailable."},{status:503});}
}


export async function PATCH(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview") return new Response(null,{status:404});
  const {id,thread}=await request.json().catch(()=>({})) ?? {};
  if (!isPhotoThread(thread) || typeof id!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) {
    return Response.json({error:"Invalid photo request."},{status:400});
  }
  try {
    const [requeued]=await companionRpc<RequestedPhoto[]>("erika_retry_requested_photo",{request_id:id,conversation:thread});
    if (requeued) return Response.json({id:requeued.id,status:requeued.status},{status:202});
    return Response.json({error:"This request cannot be retried safely."},{status:409});
  } catch {return Response.json({error:"Photo retry unavailable."},{status:503});}
}
