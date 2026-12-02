"use client";

import {useEffect,useRef,useState} from "react";
import {ScreenHeader} from "../messenger-ui";
import {PhotoViewer} from "../thread-ui";
import {readChatSnapshot,writeChatSnapshot} from "../session-chat-cache";
import type {PhotoThread,RequestedPhoto} from "@/lib/requested-photos";

const characters:PhotoThread[]=["erika","bella","mia"];
const endpoint="/api/threads/photo";
const draftKey="camera-draft";

export default function Camera() {
  const [draft,setDraft]=useState<{thread:PhotoThread;message:string}>(()=>readChatSnapshot<{thread:PhotoThread;message:string}>(draftKey) ?? {thread:"erika",message:""});
  const [jobs,setJobs]=useState<RequestedPhoto[]>([]);
  const [photo,setPhoto]=useState<string>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const sending=useRef(false);
  const attempt=useRef<{id:string;thread:PhotoThread;message:string}|undefined>(readChatSnapshot("camera-attempt"));
  const pending=jobs.some(job=>["queued","starting","pending"].includes(job.status));
  useEffect(()=>{
    const controller=new AbortController();
    let reading=false;
    async function refresh(){
      if (reading || document.hidden) return;
      reading=true;
      try {
        const response=await fetch(endpoint+"?source=camera",{signal:controller.signal,cache:"no-store"});
        if (!response.ok) throw Error();
        const payload=await response.json() as {photos:RequestedPhoto[]};
        if (!controller.signal.aborted) setJobs(payload.photos);
      } catch {if (!controller.signal.aborted) setError("Camera history couldn’t refresh.");}
      finally {reading=false;}
    }
    void refresh();
    const tick=window.setInterval(()=>void refresh(),pending ? 4000 : 15000);
    const resume=()=>void refresh();
    document.addEventListener("visibilitychange",resume);
    return ()=>{controller.abort();clearInterval(tick);document.removeEventListener("visibilitychange",resume);};
  },[pending]);

  function update(next:typeof draft) {setDraft(next);writeChatSnapshot(draftKey,next);}
  async function submit(){
    const message=draft.message.trim();
    if (!message || sending.current) return;
    const previous=attempt.current;
    const request=previous?.thread===draft.thread && previous.message===message ? previous
      : {id:crypto.randomUUID(),thread:draft.thread,message};
    attempt.current=request;
    writeChatSnapshot("camera-attempt",request);
    sending.current=true;
    setBusy(true);
    setError("");
    try {
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...request,source:"camera",approve:true})});
      const data=await response.json();
      if (!response.ok) throw Error(data.error || "The photograph couldn’t be requested.");
      setJobs(current=>[data,...current.filter(job=>job.id!==data.id)]);
      attempt.current=undefined;
      writeChatSnapshot("camera-attempt",undefined);
      update({...draft,message:""});
    } catch (err){setError(err instanceof Error ? err.message : "The photograph couldn’t be requested.");}
    finally {sending.current=false;setBusy(false);}
  }

  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Camera" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll space-y-5">
      <form className="ios-group user-form space-y-3"
        onSubmit={event=>{event.preventDefault();void submit();}}>
        <label className="block">Character
          <select className="mt-1 block w-full rounded-lg bg-[var(--panel)] p-3" value={draft.thread} disabled={busy}
            onChange={event=>update({...draft,thread:event.target.value as PhotoThread})}>
            {characters.map(name=><option key={name} value={name}>{name[0].toUpperCase()+name.slice(1)}</option>)}
          </select>
        </label>
        <label className="block">Describe the photograph
          <textarea className="mt-1 block w-full rounded-lg bg-[var(--panel)] p-3" rows={4} maxLength={1200}
            value={draft.message} disabled={busy} onChange={event=>update({...draft,message:event.target.value})}/>
        </label>
        <button type="submit" className="glass-primary camera-submit"
          disabled={busy || !draft.message.trim()}>{busy ? "Submitting…" : "Generate photo"}</button>
        {error && <p role="status">{error}</p>}
      </form>
      <section aria-label="Camera creations" className="space-y-3">
        <h2 className="text-lg font-semibold">Camera creations</h2>
        {jobs.map(job=><article key={job.id} className="ios-group camera-result">
          {job.image_path && <button type="button" aria-label="View Camera original" onClick={()=>setPhoto(job.image_path ?? undefined)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={job.image_path+"?thumb=1"} alt="" loading="lazy" className="max-h-52 rounded-lg"/>
          </button>}
          <p>{job.request_text}</p>
          {job.reply && <p>{job.reply}</p>}
          {!job.reply && job.status!=="done" && <p role="status" className="text-sm text-[var(--hint)]">
            {job.status==="failed" ? job.failure_code==="budget" ? "The photo allowance has been reached." : "The photograph couldn’t be completed." :
              job.status==="pending" ? "Generating" : "Waiting to generate"}
          </p>}
        </article>)}
      </section>
    </div>
    {photo && <PhotoViewer src={photo} close={()=>setPhoto(undefined)}/>}
  </main>;
}
