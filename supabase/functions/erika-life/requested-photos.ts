import {generateText,providerOptions,selections} from "../../../lib/model-router.ts";
import {supportedStagingText} from "../../../lib/grok-staging.ts";
import {activeCharacterPhoto} from "../../../lib/character-photo-identity.ts";
import {companionDb,companionRpc} from "../../../lib/companion-storage.ts";
import {erikaPhotoPrediction} from "../../../lib/erika-photo.ts";
import {downloadPhoto} from "../../../lib/photo-download.ts";
import {requestedPhotoTable,type RequestedPhoto} from "../../../lib/requested-photos.ts";

type Job=RequestedPhoto & {prompt:string;prediction_id:string|null;lease_at:string|null;resumed_at:string|null};
const provider="https://api.replicate.com/v1/predictions";

async function photoDirection(job:Job) {
  if (!providerOptions().some(provider=>provider.id==="xai" && provider.available)) return "";
  try {
    const route=(await selections()).direct;
    if (route.provider!=="xai" || !supportedStagingText(route)) return "";
    if (!await companionRpc<boolean>("erika_reserve_budget",{event_id:"photo-direction:"+job.id,amount:1})) return "";
    const direction=await generateText("direct",[
      {role:"system",content:"Write one short private photographic direction. Respect the explicit request and established clothes, location and identity. Add framing and camera placement only. Never supply dialogue, an identity change, or conflicting wardrobe."},
      {role:"user",content:job.prompt},
    ],100,5500,route);
    return direction.trim().slice(0,500);
  } catch {return "";}
}

async function processJob(job:Job,now:Date) {
  const lease=now.toISOString();
  const expired=encodeURIComponent(new Date(now.getTime()-4*60000).toISOString());
  const path=requestedPhotoTable+"?id=eq."+job.id;
  const [claimed]=await companionDb<Job[]>(path+"&status=eq."+job.status+
    "&or=(lease_at.is.null,lease_at.lt."+expired+")",{
    method:"PATCH",headers:{Prefer:"return=representation"},
    body:JSON.stringify({lease_at:lease,...(job.status==="queued" ? {status:"starting"} : {})}),
  });
  if (!claimed) return false;
  const settle=(change:object)=>companionDb(path+"&lease_at=eq."+encodeURIComponent(lease),{
    method:"PATCH",body:JSON.stringify({...change,lease_at:null}),
  });
  let failure=job.prediction_id ? "storage" : "unavailable";
  try {
    const token=Deno.env.get("REPLICATE_API_TOKEN");
    if (!token || job.status==="starting" || now.getTime()-Date.parse(job.resumed_at ?? job.created_at)>20*60000) {
      await settle({status:"failed",failure_code:job.status==="starting" ? "submission_uncertain" : !token ? failure : "expired"});
      return false;
    }
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
    if (job.status==="queued") {
      const [config,[settings]]=await Promise.all([activeCharacterPhoto(job.thread),
        companionDb<{photo_reservation_cents:number}[]>("erika_delivery_settings?id=eq.1&select=photo_reservation_cents")]);
      if (!config || !settings) throw Error("Photo unavailable.");
      const reserved=await companionRpc<boolean>("erika_reserve_budget",{
        event_id:"requested-photo:"+job.id,amount:settings.photo_reservation_cents,
      });
      if (!reserved) {
        const existing=await companionDb<unknown[]>("erika_usage_reservations?event_key=eq.requested-photo:"+job.id+"&select=cents&limit=1");
        await settle({status:"failed",failure_code:existing.length ? "submission_uncertain" : "budget"});
        return false;
      }
      const direction=await photoDirection(job);
      const prompt=direction ? job.prompt+"\nPrivate camera direction: "+direction : job.prompt;
      failure="submission_uncertain";
      const response=await fetch(provider,{method:"POST",headers:{...headers,"Cancel-After":"2m"},redirect:"error",
        signal:AbortSignal.timeout(15000),body:JSON.stringify(erikaPhotoPrediction(prompt,config))});
      if (!response.ok) {
        failure=response.status<500 ? "provider_rejected" : "submission_uncertain";
        console.warn(JSON.stringify({worker:"photo-request",id:job.id,stage:"submit",status:response.status}));
        throw Error("Photo provider rejected the request.");
      }
      const prediction=await response.json();
      if (typeof prediction.id!=="string" || !/^[a-z0-9]+$/i.test(prediction.id)) throw Error("Photo prediction missing.");
      await settle({status:"pending",prediction_id:prediction.id});
      return false;
    }
    if (!job.prediction_id) throw Error("Photo prediction missing.");
    const response=await fetch(provider+"/"+encodeURIComponent(job.prediction_id),{
      headers,redirect:"error",signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (response.status===404) {failure="expired";throw Error("Photo prediction expired.");}
      await settle({});
      return false;
    }
    const prediction=await response.json();
    if (["failed","canceled"].includes(prediction.status)) {failure="provider_failed";throw Error("Photo generation failed.");}
    if (prediction.status!=="succeeded") {await settle({});return false;}
    const result=Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
    const {bytes,contentType,extension}=await downloadPhoto(result);
    const name=job.thread+"-request-"+job.id+"."+extension;
    const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const upload=await fetch(Deno.env.get("SUPABASE_URL")+"/storage/v1/object/erika-photos/"+name,{
      method:"POST",headers:{apikey:key!,Authorization:"Bearer "+key,"Content-Type":contentType,"x-upsert":"true"},
      body:bytes,redirect:"error",signal:AbortSignal.timeout(12000),
    });
    if (!upload.ok) throw Error("Photo storage failed.");
    await settle({status:"done",image_path:"/api/photos/"+name,delivered_at:new Date().toISOString()});
    return true;
  } catch {
    console.warn(JSON.stringify({worker:"photo-request",id:job.id,stage:failure}));
    await settle({status:"failed",failure_code:failure});
    return false;
  }
}

export async function drainRequestedPhotos(now:Date) {
  const expired=encodeURIComponent(new Date(now.getTime()-4*60000).toISOString());
  const jobs=await companionDb<Job[]>(requestedPhotoTable+"?status=in.(queued,starting,pending)"+
    "&or=(lease_at.is.null,lease_at.lt."+expired+")&order=created_at.asc&limit=1");
  for (const job of jobs) await processJob(job,now);
}
