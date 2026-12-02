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
  if (job.reply && job.status!=="failed" || job.reply && job.failure_code==="authorization") return <p className="my-1 text-sm">{job.reply}</p>;
  if (job.status!=="failed") return null;
  const reason=job.failure_code;
  const retry=["unavailable","budget","storage"].includes(reason ?? "");
  const status=reason==="budget" ? "The photo allowance has been reached."
    : reason==="submission_uncertain" ? "We couldn’t confirm whether the photo went through."
    : reason==="storage" ? "The photo couldn’t be saved."
    : reason==="expired" ? "The photo request expired." : "The photo couldn’t be sent.";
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
        setNotice("Trying again…");
      } catch {setNotice("Retry unavailable.");}
      finally {submitting.current=false;setRetrying(false);}
    }}>Retry</button>}
  </div>;
}
