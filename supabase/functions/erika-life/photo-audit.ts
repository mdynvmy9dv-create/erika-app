import {summarizePhotoSchema} from "../../../lib/replicate-photo-schema.ts";
import {readPrivatePhoto} from "../../../lib/private-photo-store.ts";
import {downloadPhoto} from "../../../lib/photo-download.ts";
import {activeCharacterPhoto,photoCharacters} from "../../../lib/character-photo-identity.ts";
import {companionDb} from "../../../lib/companion-storage.ts";

const fields=["model","lora_scale","guidance_scale","num_inference_steps","go_fast","aspect_ratio","megapixels","num_outputs",
  "output_format","output_quality","prompt_strength","seed","extra_lora","extra_lora_scale","prompt_enhancement","enhance_prompt","disable_safety_checker","nsfw","post_processing"];

export async function auditPhotoInputs(token:string) {
  const base="https://api.replicate.com/v1";
  const get=async(path:string)=>{
    const response=await fetch(base+path,{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(8000)});
    return {status:response.status,data:response.ok ? await response.json() : null};
  };
  const [identities,jobs,messages,failed]=await Promise.all([
    Promise.all(photoCharacters.map(async character=>{
      const config=await activeCharacterPhoto(character);
      if (!config) return {character,available:false};
      const {status,data}=await get("/models/"+config.model+"/versions/"+config.version);
      const properties=data?.openapi_schema?.components?.schemas?.Input?.properties ?? {};
      return {character,status,checker:summarizePhotoSchema(config,data?.openapi_schema?.components?.schemas?.Input?.properties).checker,version:config.version,hardware:data?.hardware??null,
        detailSchema:Object.fromEntries(["aspect_ratio","image","prompt_strength","megapixels","output_format","extra_lora","extra_lora_scale","go_fast","guidance_scale","num_inference_steps","lora_scale"].filter(key=>properties[key]).map(key=>[key,properties[key]])),
        explicit:config.parameters,defaults:Object.fromEntries(fields.filter(key=>Object.hasOwn(properties,key))
          .map(key=>[key,properties[key]?.default ?? null]))};
    })),
    companionDb<{thread:string;prediction_id:string;prompt:string}[]>(
      "erika_requested_photos?status=eq.done&prediction_id=not.is.null&select=thread,prediction_id,prompt&order=delivered_at.desc&limit=5"),
    companionDb<{image:string}[]>("messages?image=like./api/photos/erika-*&select=image&order=created_at.desc&limit=5"),
    companionDb<{thread:string;prediction_id:string}[]>(
      "erika_requested_photos?status=eq.failed&prediction_id=not.is.null&select=thread,prediction_id&order=created_at.desc&limit=5"),
  ]);
  const summarize=(input:Record<string,unknown>|undefined)=>{
    const prompt=typeof input?.prompt==="string" ? input.prompt : "";
    const markers=["photorealistic","professional","cinematic","glamour","studio","editorial","natural skin texture","natural lighting","mirror selfie","front-camera","candid","iPhone","wardrobe","Current setting","Continuity outfit"];
    return {promptChars:prompt.length || null,words:prompt ? prompt.split(/\s+/).length : null,
      markers:markers.filter(marker=>prompt.toLowerCase().includes(marker.toLowerCase())),
      submitted:input ? Object.fromEntries(fields.filter(key=>key!=="extra_lora" && Object.hasOwn(input,key)).map(key=>[key,input[key]])) : null,
    };
  };
  const delivered=await Promise.all(jobs.map(async job=>{
    if (!/^[a-z0-9]+$/i.test(job.prediction_id)) return {character:job.thread,status:"invalid"};
    const {status,data}=await get("/predictions/"+job.prediction_id);
    return {character:job.thread,status,version:data?.version??null,providerStatus:data?.status??null,
      queuePromptChars:job.prompt.length,predictionSeconds:data?.metrics?.predict_time??null,...summarize(data?.input)};
  }));
  const failureEvidence=await Promise.all(failed.map(async job=>{
    if (!/^[a-z0-9]+$/i.test(job.prediction_id)) return {character:job.thread,status:"invalid"};
    const {status,data}=await get("/predictions/"+job.prediction_id);
    const error=typeof data?.error==="string" ? data.error : "";
    const codes=[...new Set(error.match(/\bE[1-9][0-9]{3}\b/g) ?? [])].slice(0,4);
    const classification=/\b(?:safety check(?:er)?|content moderation|nsfw|sensitive content|flagged as sensitive)\b/i.test(error)
      ? "provider_reported_safety" : error ? "provider_error_present" : "unavailable";
    return {character:job.thread,status,providerStatus:data?.status??null,classification,codes};
  }));
  const listing=await get("/predictions");
  const predictions=Array.isArray(listing.data?.results) ? listing.data.results : [];
  const names=[...new Set(messages.map(row=>row.image.split("/").at(-1) ?? ""))]
    .filter(name=>/^erika-\d{13}-[0-9a-f-]{36}\.(webp|png|jpg)$/.test(name)).slice(0,3);
  const hash=async(bytes:Uint8Array)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(bytes)));
  const direct=await Promise.all(names.map(async name=>{
    const time=Number(name.split("-")[1]);
    const candidates=predictions.filter(item=>{
      const finished=Date.parse(item.completed_at);
      return item.status==="succeeded" && finished<=time+1000 && finished>=time-45000;
    }).slice(0,3);
    if (!candidates.length) return {matched:false,candidates:0};
    try {
      const reference=await hash((await readPrivatePhoto(name)).bytes);
      for (const item of candidates) {
        try {
          const url=Array.isArray(item.output) ? item.output[0] : item.output;
          if (typeof url!=="string") continue;
          const candidate=await hash((await downloadPhoto(url)).bytes);
          if (candidate.every((byte,i)=>byte===reference[i])) return {matched:true,version:item.version,
            predictionSeconds:item.metrics?.predict_time??null,...summarize(item.input)};
        } catch { /* Expired provider outputs cannot establish the match. */ }
      }
    } catch { /* Keep the report bounded to verified matches. */ }
    return {matched:false,candidates:candidates.map(item=>({version:item.version,
      delayMs:time-Date.parse(item.completed_at),predictionSeconds:item.metrics?.predict_time??null,...summarize(item.input)}))};
  }));
  return {identities,delivered,direct,failureEvidence,historyPage:listing.status};
}
