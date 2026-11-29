import {activeCharacterPhoto} from "../../../lib/character-photo-identity.ts";
import {companionDb,companionRpc} from "../../../lib/companion-storage.ts";
import {erikaPhotoPrediction} from "../../../lib/erika-photo.ts";
import {downloadPhoto} from "../../../lib/photo-download.ts";
import {requestedPhotoTable,type RequestedPhoto} from "../../../lib/requested-photos.ts";

type Job=RequestedPhoto & {prompt:string;prediction_id:string|null;lease_at:string|null};
const provider="https://api.replicate.com/v1/predictions";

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
  try {
    const token=Deno.env.get("REPLICATE_API_TOKEN");
    if (!token || job.status==="starting" || now.getTime()-Date.parse(job.created_at)>20*60000) {
      await settle({status:"failed"});
      return false;
    }
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
    if (job.status==="queued") {
      const [config,[settings]]=await Promise.all([activeCharacterPhoto(job.thread),
        companionDb<{photo_reservation_cents:number}[]>("erika_delivery_settings?id=eq.1&select=photo_reservation_cents")]);
      if (!config || !settings || !await companionRpc<boolean>("erika_reserve_budget",{
        event_id:"requested-photo:"+job.id,amount:settings.photo_reservation_cents,
      })) throw Error("Photo unavailable or budget exhausted.");
      const response=await fetch(provider,{method:"POST",headers:{...headers,"Cancel-After":"2m"},redirect:"error",
        signal:AbortSignal.timeout(15000),body:JSON.stringify(erikaPhotoPrediction(job.prompt,config))});
      if (!response.ok) throw Error("Photo provider rejected the request.");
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
      if (response.status===404) throw Error("Photo prediction expired.");
      await settle({});
      return false;
    }
    const prediction=await response.json();
    if (["failed","canceled"].includes(prediction.status)) throw Error("Photo generation failed.");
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
    await settle({status:"failed"});
    return false;
  }
}

export async function drainRequestedPhotos(now:Date) {
  const expired=encodeURIComponent(new Date(now.getTime()-4*60000).toISOString());
  const jobs=await companionDb<Job[]>(requestedPhotoTable+"?status=in.(queued,starting,pending)"+
    "&or=(lease_at.is.null,lease_at.lt."+expired+")&order=created_at.asc&limit=1");
  for (const job of jobs) await processJob(job,now);
}
