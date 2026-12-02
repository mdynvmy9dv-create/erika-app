import {pilotEnv,imageProvider,falIdentity,falInput,submitFal,pollFal} from "./image-provider.ts";
import {photoRoute,extractVisualSpec,composeFlux} from "../../../lib/photography/visual-spec.ts";
import {resolvePhotoPlan} from "../../../lib/phone-photography.ts";
import {applyProfileParameters,resolveProfile,selectPhotoProfile} from "../../../lib/photography/profiles.ts";
import {activeEngineRevision,previewPhotograph} from "../../../lib/photography/studio.ts";
import {assessmentFilter,isPhotoAssessment,photoAssessmentLabel,photoAssessmentSeed} from "../../../lib/photo-assessment.ts";
import {planPhonePhotoWithTrace} from "../../../lib/photo-planning.ts";
import {phonePhotoPrompt,type PhotoMoment} from "../../../lib/phone-photography.ts";
import {activePhotoStyle} from "../../../lib/photo-style-store.ts";
import {activeCharacterPhoto} from "../../../lib/character-photo-identity.ts";
import {companionDb,companionRpc} from "../../../lib/companion-storage.ts";
import {erikaPhotoPrediction} from "../../../lib/erika-photo.ts";
import {downloadPhoto} from "../../../lib/photo-download.ts";
import {requestedPhotoTable,type RequestedPhoto} from "../../../lib/requested-photos.ts";

type ProviderResult={status:"succeeded"|"failed"|"canceled";version?:string;seconds?:number};

type Job=RequestedPhoto & {prompt:string;comparison_label:string|null;submitted_input?:{version:string;input:ReturnType<typeof erikaPhotoPrediction>["input"];style?:string;plan?:unknown};capture_context:PhotoMoment|null;prediction_id:string|null;lease_at:string|null;resumed_at:string|null};
import {isSpontaneousPolicy,spontaneousEligible} from "../../../lib/spontaneous-photo-policy.ts";
import {portlandTime} from "../../../lib/life-schedule.ts";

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
  let providerResult:ProviderResult|undefined;
  const terminalTrace=()=>job.submitted_input && providerResult
    ? {submitted_input:{...job.submitted_input,providerResult}}
    : {};
  let failure=job.prediction_id ? "storage" : "unavailable";
  try {
    const token=Deno.env.get("REPLICATE_API_TOKEN");
    const read=await pilotEnv((name:string)=>Deno.env.get(name),job.thread,job.prediction_id);
    const selected=imageProvider(read,job.prediction_id,job.thread);
    const credential=selected==="fal" ? read("FAL_KEY") : token;
    if (!credential || job.status==="starting" || now.getTime()-Date.parse(job.resumed_at ?? job.created_at)>20*60000) {
      await settle({status:"failed",failure_code:job.status==="starting" ? "submission_uncertain" : !credential ? failure : "expired"});
      return false;
    }
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
    if (job.status==="queued") {
      const [config,[settings]]=await Promise.all([activeCharacterPhoto(job.thread),
        companionDb<{photo_reservation_cents:number}[]>("erika_delivery_settings?id=eq.1&select=photo_reservation_cents")]);
      if (!config || !settings) throw Error("Photo unavailable.");
      if (job.origin==="spontaneous") {
        const [authorization]=await companionDb<{spontaneous_photo_policy:unknown;photos:boolean}[]>(
          "erika_delivery_settings?id=eq.1&select=spontaneous_photo_policy,photos");
        const {day,hour}=portlandTime(now);
        const policy=authorization?.spontaneous_photo_policy;
        if (authorization?.photos || day!==portlandTime(new Date(job.created_at)).day ||
            !isSpontaneousPolicy(policy) || !spontaneousEligible(policy,job.thread,day,hour)) {
          await settle({status:"failed",failure_code:"authorization"});
          return false;
        }
      }
      const context=job.capture_context;
      const assessment=isPhotoAssessment(job.comparison_label);
      const staging=Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
      const prebuilt=job.comparison_label?.startsWith("assessment-engine-");
      const comparison=job.comparison_label && (!assessment || prebuilt) ? job.submitted_input : undefined;
      if (assessment && (!staging || !context ||
        (job.comparison_label===photoAssessmentLabel && config.parameters.disable_safety_checker===true))) {
        await settle({status:"failed",failure_code:"authorization"});
        return false;
      }
      const approvedDisabledChecker=staging && config.parameters.disable_safety_checker===true;
      if (job.comparison_label && (!assessment || prebuilt) && (!comparison || comparison.version!==config.version ||
        (comparison.input.disable_safety_checker===true && !approvedDisabledChecker) || comparison.input.num_outputs!==1)) {
        await settle({status:"failed",failure_code:"unavailable"});
        return false;
      }
      const identity=selected==="fal" ? falIdentity(read,job.thread,config.parameters.lora_scale) : undefined;
      const target=context && !job.comparison_label ? ("delivery_mode" in context ? context : photoRoute(job.thread,context).target) : undefined;
      const currentPlan=target ? resolvePhotoPlan(job.thread,target) : undefined;
      let visualSource:string|undefined;
      const visual=target && currentPlan?.subject==="character" ? await extractVisualSpec(job.thread,target,"photo-direction:"+job.id,source=>{visualSource=source;}) : undefined;
      const revision=staging && context && !job.comparison_label ? await activeEngineRevision() : undefined;
      const directed=!visual && revision && context ? await previewPhotograph(job.thread,context,selected==="fal" ? null : token!,revision.config,
        {eventId:"photo-direction:"+job.id}) : undefined;
      const reserved=await companionRpc<boolean>("erika_reserve_budget",{
        event_id:"requested-photo:"+job.id,amount:settings.photo_reservation_cents,
      });
      if (!reserved) {
        const existing=await companionDb<unknown[]>("erika_usage_reservations?event_key=eq.requested-photo:"+job.id+"&select=cents&limit=1");
        await settle({status:"failed",failure_code:existing.length ? "submission_uncertain" : "budget"});
        return false;
      }
      const [capture,style]=await Promise.all([
        context && !visual && !comparison && !directed ? planPhonePhotoWithTrace(job.thread,context,"photo-direction:"+job.id) : null,
        directed ? Promise.resolve(directed.style) : activePhotoStyle(),
      ]);
      const plan=capture?.plan;
      const prompt=visual ? composeFlux(config.trigger,visual) : context && plan ? phonePhotoPrompt(context,plan,style) : job.prompt;
      const generationConfig=assessment ? {...config,parameters:{...config.parameters,seed:photoAssessmentSeed,num_outputs:1}} : visual && revision && target && currentPlan ? applyProfileParameters(config,resolveProfile(selectPhotoProfile(target,currentPlan),job.thread,revision.config).parameters) : config;
      const payload=comparison ? {version:comparison.version,input:comparison.input}
        : directed?.payload ?? erikaPhotoPrediction(prompt,generationConfig,!!visual || !!plan,plan?.subject!=="surroundings");
      const falPayload=identity ? falInput(payload.input.prompt,identity,approvedDisabledChecker && payload.input.disable_safety_checker===true) : undefined;
      if (!comparison || falPayload) await companionDb(path+"&lease_at=eq."+encodeURIComponent(lease),{
        method:"PATCH",body:JSON.stringify({submitted_input:{...payload,...(falPayload ? {provider:selected,endpoint:"fal-ai/flux-lora",falSettings:{scale:identity!.scale,image_size:falPayload.image_size,enable_safety_checker:falPayload.enable_safety_checker}} : {}),style:directed?.style ?? (plan ? style : "legacy"),plan:visual ?? directed?.plan ?? plan,
          ...(directed ? {engine:{revision:revision?.id,profile:directed.profile,structured:directed.structured}} : {}),
          visualSource,decision:capture && {source:capture.source,suggestion:capture.suggestion},
          identity:{model:config.model,trigger:config.trigger}}}),
      });
      failure="submission_uncertain";
      if (falPayload) {
        const id=await submitFal(falPayload);
        await settle({status:"pending",prediction_id:id});
        return false;
      }
      const response=await fetch(provider,{method:"POST",headers:{...headers,"Cancel-After":"2m"},redirect:"error",
        signal:AbortSignal.timeout(15000),body:JSON.stringify(payload)});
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
    const response=selected==="fal" ? await pollFal(job.prediction_id) : await fetch(provider+"/"+encodeURIComponent(job.prediction_id),{
      headers,redirect:"error",signal:AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (response.status===404) {failure="expired";throw Error("Photo prediction expired.");}
      await settle({});
      return false;
    }
    const prediction=await response.json();
    const status=prediction.status;
    if (status!=="succeeded" && status!=="failed" && status!=="canceled") {await settle({});return false;}
    const version=prediction.version;
    const seconds=prediction.metrics?.predict_time;
    providerResult={status,
      ...(typeof version==="string" && /^[a-f0-9]{64}$/.test(version) ? {version} : {}),
      ...(typeof seconds==="number" && Number.isFinite(seconds) && seconds>=0 ? {seconds} : {}),
    };
    if (status!=="succeeded") {failure="provider_failed";throw Error("Photo generation failed.");}
    const result=Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
    const {bytes,contentType,extension}=await downloadPhoto(result,selected);
    const name=job.thread+"-request-"+job.id+"."+extension;
    const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const upload=await fetch(Deno.env.get("SUPABASE_URL")+"/storage/v1/object/erika-photos/"+name,{
      method:"POST",headers:{apikey:key!,Authorization:"Bearer "+key,"Content-Type":contentType,"x-upsert":"true"},
      body:bytes,redirect:"error",signal:AbortSignal.timeout(12000),
    });
    if (!upload.ok) throw Error("Photo storage failed.");
    await settle({...terminalTrace(),status:"done",image_path:"/api/photos/"+name,delivered_at:new Date().toISOString()});
    return true;
  } catch {
    console.warn(JSON.stringify({worker:"photo-request",id:job.id,stage:failure}));
    await settle({...terminalTrace(),status:"failed",failure_code:failure});
    return false;
  }
}

export async function drainRequestedPhotos(now:Date,assessmentOnly=false) {
  const expired=encodeURIComponent(new Date(now.getTime()-4*60000).toISOString());
  const jobs=await companionDb<Job[]>(requestedPhotoTable+"?status=in.(queued,starting,pending)"+
    "&or=(lease_at.is.null,lease_at.lt."+expired+")&order=created_at.asc&limit=3"+
    (assessmentOnly ? "&comparison_label=in."+assessmentFilter : ""));
  await Promise.allSettled(jobs.map(job=>processJob(job,now)));
}
