"use client";
import {useRef,useState} from "react";
import type {PhotoThread,RequestedPhoto} from "@/lib/requested-photos";

export async function submitPhoto(id:string,thread:PhotoThread,message:string) {
  const send=(approve?:true)=>fetch("/api/threads/photo",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({thread,id,message,approve})});
  let response=await send();
  if (response.status===428) {
    if (!window.confirm("Generate this photo using the staging allowance?")) return null;
    response=await send(true);
  }
  const result=await response.json();
  if (!response.ok) throw Error(result.error || "Photo request unavailable.");
  return result as RequestedPhoto;
}

export function RequestedPhotoStatus({job}:{job:RequestedPhoto}) {
  const [notice,setNotice]=useState("");
  const [retrying,setRetrying]=useState(false);
  const submitting=useRef(false);
  if (job.status==="done") return null;
  const reason=job.failure_code;
  const retry=job.status==="failed" && ["unavailable","budget","storage"].includes(reason ?? "");
  const status=job.status==="queued" ? "Photo queued"
    : job.status==="starting" || job.status==="pending" ? "Preparing photo"
    : reason==="budget" ? "Photo paused · not enough allowance"
    : reason==="submission_uncertain" ? "Photo outcome unknown · retry disabled to avoid a duplicate"
    : reason==="storage" ? "Photo couldn’t be saved"
    : reason==="provider_rejected" || reason==="provider_failed" ? "Photo generation failed"
    : reason==="expired" ? "Photo request expired" : "Photo unavailable";
  return <div className="my-1 flex flex-wrap justify-end gap-2 text-xs text-[var(--hint)]" role="status">
    <span>{notice || status}</span>
    {retry && <button type="button" disabled={retrying} className="text-[var(--accent)]" onClick={async()=>{
      if (submitting.current) return;
      submitting.current=true;
      setRetrying(true);
      setNotice("");
      try {
        const response=await fetch("/api/threads/photo",{method:"PATCH",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({id:job.id,thread:job.thread})});
        if (!response.ok) {setNotice((await response.json()).error || "Retry unavailable.");return;}
        setNotice("Retry queued");
      } catch {setNotice("Retry unavailable.");}
      finally {submitting.current=false;setRetrying(false);}
    }}>Retry</button>}
  </div>;
}
