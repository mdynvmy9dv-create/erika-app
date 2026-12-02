"use client";

import {useEffect,useState} from "react";
import type {summarizePhotoSchema} from "@/lib/replicate-photo-schema";

type Parameters=ReturnType<typeof summarizePhotoSchema>["configured"];
type Model={available:boolean;character:string;model?:string;version?:string;trigger?:string}&
  Partial<ReturnType<typeof summarizePhotoSchema>>;
type Job={id:string;character:string;purpose:string;assessmentCase?:string;studyFixture?:string;studyVariant?:string;
  status:string;failure?:string;image?:string;
  provider?:string;providerPredictionId?:string;safetyChecker:string;reservedCents:number|null;parameters:Parameters;
  providerResult?:{status:string;version?:string;seconds?:number}};
type Report={provider:string;models:Model[];jobs:Job[]};

const labels:Record<string,string>={
  lora_scale:"LoRA strength",guidance_scale:"Guidance",num_inference_steps:"Steps",megapixels:"Resolution (MP)",
  aspect_ratio:"Aspect ratio",num_outputs:"Outputs",output_format:"Format",width:"Width",height:"Height",
  seed:"Seed",go_fast:"Fast mode",output_quality:"Output quality",model:"Model mode",prompt_strength:"Image-to-image strength",
  disable_safety_checker:"Disable checker flag",
};
const title=(value:string)=>value ? value[0].toUpperCase()+value.slice(1) : "Unknown";

function ParametersTable({parameters,configured}:{parameters:Parameters;configured?:Parameters}) {
  return <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
    {Object.entries(parameters).map(([key,value])=><div key={key}>
      <dt>{labels[key] ?? key}</dt>
      <dd className="font-medium">{String(value)}{configured && !Object.hasOwn(configured,key) ? " · model default" : ""}</dd>
    </div>)}
  </dl>;
}

export default function PhotoDiagnostics() {
  const [report,setReport]=useState<Report>();
  const [error,setError]=useState("");
  const [study,setStudy]=useState(false);
  const [dimensions,setDimensions]=useState<Record<string,string>>({});
  const [assessmentPrompts,setAssessmentPrompts]=useState<Record<string,string>>({});
  const phaseFour=report?.jobs.filter(job=>job.studyFixture==="Phase 4 prompt architecture")
    .sort((a,b)=>(a.studyVariant ?? "").localeCompare(b.studyVariant ?? "")) ?? [];
  async function inspectDimensions(jobId:string) {
    setDimensions(current=>({...current,[jobId]:"Checking…"}));
    try {
      const response=await fetch("/api/admin/photo-diagnostics?job="+encodeURIComponent(jobId),{cache:"no-store"});
      if (!response.ok) throw Error();
      const {outputDimensions,jobs}=await response.json();
      const trace=jobs?.[0]?.engineTrace;
      const prompt=trace ? JSON.stringify(trace,null,2) : jobs?.[0]?.assessmentPrompt;
      if (typeof prompt==="string") setAssessmentPrompts(current=>({...current,[jobId]:prompt}));
      setDimensions(current=>({...current,[jobId]:outputDimensions
        ? outputDimensions.width+" × "+outputDimensions.height+" px" : "Dimensions unavailable"}));
    } catch {
      setDimensions(current=>({...current,[jobId]:"Dimensions unavailable"}));
    }
  }
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/admin/photo-diagnostics"+(study ? "?study=engine" : ""),{signal:controller.signal,cache:"no-store"})
      .then(response=>{if (!response.ok) throw Error();return response.json();})
      .then(setReport).catch(()=>{if (!controller.signal.aborted) setError("Photo diagnostics are unavailable.");});
    return ()=>controller.abort();
  },[study]);
  function showStudy(next:boolean) {
    if (next===study) return;
    setError("");
    setReport(undefined);
    setStudy(next);
  }
  return <section className="space-y-4 my-6">
    <h2 className="text-xl font-semibold">Photography diagnostics</h2>
    <div className="flex gap-3 text-sm">
      <button type="button" aria-pressed={!study} onClick={()=>showStudy(false)} className="underline">Recent predictions</button>
      <button type="button" aria-pressed={study} onClick={()=>showStudy(true)} className="underline">Photography engine study</button>
    </div>
    {!report && <p role="status">{error || "Checking the active model versions…"}</p>}
    {report && <>
      {!!phaseFour.length && <section aria-label="Phase 4 prompt architecture" className="space-y-3">
        <h3 className="text-lg font-semibold">Phase 4 prompt architecture</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {phaseFour.map(job=><article key={job.id} className="space-y-2 rounded-xl border border-neutral-500/30 p-2">
            <h4 className="font-semibold">{job.studyVariant}</h4>
            {job.image ? <a href={job.image} aria-label={job.studyVariant+" full-resolution original"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={job.image} alt={job.studyVariant+" full-body mirror selfie"} loading="lazy"
                className="aspect-[9/16] w-full rounded-lg object-contain"/>
            </a> : <p role="status">{title(job.status)}</p>}
            <details onToggle={event=>{
              if (event.currentTarget.open && !dimensions[job.id]) void inspectDimensions(job.id);
            }}>
              <summary className="text-sm">Submitted prompt and settings</summary>
              {dimensions[job.id] && <p className="text-sm">{dimensions[job.id]}</p>}
              <ParametersTable parameters={job.parameters}/>
              {assessmentPrompts[job.id] && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{assessmentPrompts[job.id]}</p>}
            </details>
          </article>)}
        </div>
      </section>}
      <p className="text-sm">Identity model configuration <strong>{report.provider}</strong></p>
      <p className="text-sm">Model settings apply to inference. Replicate’s usage policies and model license terms apply independently.</p>
      <p className="text-sm"><a href="https://replicate.com/docs/topics/predictions/safety-checking" className="underline">Safety checking</a>
        {" · "}<a href="https://replicate.com/acceptable-use-policy" className="underline">Acceptable use</a></p>
      {report.models.map(model=><article key={model.character} className="rounded-xl border border-neutral-500/30 p-3 space-y-2">
        <h3 className="font-semibold">{title(model.character)}</h3>
        {model.available && model.checker ? <>
          <p className="text-sm break-all">{model.model}<br/><code>{model.version}</code></p>
          <p className="text-sm">Identity trigger <code>{model.trigger}</code></p>
          <p className="text-sm">Checker {title(model.checker.effective)} · App {title(model.checker.application)} · Model default {title(model.checker.default)}</p>
          <p className="text-sm">Checker supported {model.checker.supported===null ? "Unknown" : model.checker.supported ? "Yes" : "No"}
            {model.checker.parameter && <> · <code>{model.checker.parameter}</code>{model.checker.values.length>0 && <> · {model.checker.values.map(String).join(" / ")}</>}</>}</p>
          {model.effectiveParameters && <ParametersTable parameters={model.effectiveParameters} configured={model.configured}/>}
        </> : <p>Approved model unavailable.</p>}
      </article>)}
      <details open><summary className="font-semibold">{study ? "Isolated comparison records" : "Recent prediction records"}</summary>
        <p className="text-sm my-2">Reservations count against the staging cap. Provider invoice amounts are unavailable here.</p>
        {report.jobs.map(job=><details key={job.id} className="my-2 rounded-xl border border-neutral-500/30 p-3">
          <summary>{title(job.character)} · {title(job.purpose)} · {title(job.status)}</summary>
          {job.assessmentCase && <p className="text-sm mt-2">{job.assessmentCase.replace("assessment-","").replace("-v1","").replaceAll("-"," ")}</p>}
          {job.studyFixture && <p className="text-sm">{title(job.studyFixture)}{job.studyVariant ? " · "+job.studyVariant : ""}</p>}
          <p className="text-sm mt-2">Checker {title(job.safetyChecker)} · {job.reservedCents===null ? "No reservation shown" : "$"+(job.reservedCents/100).toFixed(2)+" reserved"}</p>
          {job.failure && <p className="text-sm">Failure {job.failure.replaceAll("_"," ")}</p>}
          {job.providerPredictionId && <p className="text-sm break-all">{job.provider} prediction <code>{job.providerPredictionId}</code></p>}
          {job.providerResult && <p className="text-sm">{job.provider} {job.providerResult.status}{job.providerResult.seconds!==undefined ? " · "+job.providerResult.seconds.toFixed(2)+" s" : ""}</p>}
          {job.image && <div className="flex flex-wrap gap-3 text-sm">
            <a href={job.image} className="underline">Open private original</a>
            {dimensions[job.id] ? <span role="status">{dimensions[job.id]}</span>
              : <button type="button" className="underline" onClick={()=>void inspectDimensions(job.id)}>Inspect original</button>}
          </div>}
          {assessmentPrompts[job.id] && <details className="my-2 text-sm">
            <summary>Submitted prompt and trace</summary>
            <p className="mt-1 whitespace-pre-wrap break-words">{assessmentPrompts[job.id]}</p>
          </details>}
          <ParametersTable parameters={job.parameters}/>
        </details>)}
      </details>
    </>}
  </section>;
}
