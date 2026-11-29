import {requestedPhotoScene} from "@/lib/photo-scene";
import {gymOutfitChangeRequested,looksLikePhotoRequest} from "@/lib/photo-request-intent";
import {advanceWardrobe,requestedGymOutfit} from "@/lib/wardrobe-store";
import {getVisualEnvironment} from "@/lib/visual-environments";
import {activeCharacterPhoto} from "@/lib/character-photo-identity";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {portlandTime} from "@/lib/life-schedule";
import {requireOwner} from "@/lib/owner-auth";
import {isPhotoThread,recentRequestedPhotos,requestedPhotoFields,requestedPhotoTable,type RequestedPhoto} from "@/lib/requested-photos";
import {socialRoutines} from "@/lib/social-routines";

export async function POST(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  if (process.env.VERCEL_ENV!=="preview") return new Response(null,{status:404});
  const input=await request.json().catch(()=>null);
  const {id,thread,approve}=input ?? {};
  const message=typeof input?.message==="string" ? input.message.trim() : "";
  if (!isPhotoThread(thread) || (approve!==true && !looksLikePhotoRequest(message)) || typeof id!=="string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || !message || message.length>1200) {
    return Response.json({error:"Confirm a valid photo request."},{status:400});
  }
  try {
    const lookup=requestedPhotoTable+"?id=eq."+id+"&thread=eq."+thread+"&select="+requestedPhotoFields;
    const [previous]=await companionDb<RequestedPhoto[]>(lookup);
    if (previous) return previous.request_text===message ? Response.json(previous)
      : Response.json({error:"Photo request ID is already in use."},{status:409});
    if (!await activeCharacterPhoto(thread)) return Response.json({error:"This character’s photo model is unavailable."},{status:409});
    let prompt:string;
    if (thread==="erika") {
      const outfit=await (gymOutfitChangeRequested(message) ? requestedGymOutfit() : advanceWardrobe()).catch(()=>null);
      const environment=await getVisualEnvironment(outfit).catch(()=>null);
      prompt=requestedPhotoScene(message,"",outfit,environment);
    } else {
      const name=thread==="bella" ? "Bella" : "Mia";
      const now=portlandTime(new Date());
      const routine=socialRoutines(now.day)[name];
      const [recent]=await companionDb<{content:{routines?:Partial<Record<typeof name,typeof routine>>}}[]>(
        "erika_life_events?task=eq.background&status=eq.done&day=eq."+now.day+"&select=content&limit=1").catch(()=>[]);
      const context=recent?.content.routines?.[name] ?? routine;
      prompt=`A casual phone photograph of ${name}. Explicit request takes priority: ${message}\nFor details the request leaves open, use this context: ${context.activity}, ${context.location}, wearing ${context.outfit}. Natural posture and everyday framing.`;
    }
    const [row]=await companionDb<RequestedPhoto[]>(requestedPhotoTable+"?on_conflict=id&select="+requestedPhotoFields,{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
      body:JSON.stringify({id,thread,request_text:message,prompt}),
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
    const thread=new URL(request.url).searchParams.get("thread");
    if (thread!==null) {
      if (!isPhotoThread(thread)) return Response.json({error:"Unknown conversation."},{status:400});
      return Response.json({photos:await recentRequestedPhotos(thread)},{headers:{"Cache-Control":"private, no-store"}});
    }
    const photos=await companionDb<Pick<RequestedPhoto,"id"|"thread"|"image_path"|"delivered_at">[]>(
      requestedPhotoTable+"?status=eq.done&select=id,thread,image_path,delivered_at&order=delivered_at.desc&limit=100");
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
