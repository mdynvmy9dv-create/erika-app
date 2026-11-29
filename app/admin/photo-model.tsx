"use client";
import { useEffect, useState } from "react";
import type { PhotoConfig, PhotoRevision } from "@/lib/erika-photo";

const fields = [
  ["label","Configuration label"],["model","Replicate model (owner/name)"],
  ["version","Version ID"],["trigger","Trigger word"],
] as const;

export default function PhotoModel() {
  const [revisions,setRevisions]=useState<PhotoRevision[]>([]);
  const [active,setActive]=useState<number>();
  const [draft,setDraft]=useState<PhotoConfig>();
  const [params,setParams]=useState("{}");
  const [status,setStatus]=useState("Loading photo model…");
  const [saving,setSaving]=useState(false);
  function loadDraft(config:PhotoConfig) {
    const {label,model,version,trigger,parameters}=config;
    setDraft({label,model,version,trigger,parameters});
    setParams(JSON.stringify(parameters,null,2));
  }
  async function reload() {
    const response=await fetch("/api/admin/photo-model",{cache:"no-store"});
    if(!response.ok)throw Error("Couldn’t load photo model settings.");
    const data=await response.json();
    setRevisions(data.revisions);
    setActive(data.activeId);
    const selected=data.revisions.find((revision:PhotoRevision)=>revision.id===data.activeId);
    if(selected)loadDraft(selected);
  }
  useEffect(()=>{reload().then(()=>setStatus("")).catch(()=>setStatus("Couldn’t load photo model settings."));},[]);
  async function update(value:unknown) {
    setSaving(true);
    try {
      const response=await fetch("/api/admin/photo-model",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});
      const data=await response.json();
      if(!response.ok)throw Error(data.error);
      await reload();
      setStatus("Active photo model updated.");
    } catch(error){setStatus(error instanceof Error?error.message:"Couldn’t apply photo settings.");}
    finally{setSaving(false);}
  }
  return <section className="mt-10">
    <h2 className="text-2xl font-semibold">Photo model</h2>
    <p className="my-2 text-sm text-neutral-300">Changes apply to the next chat or spontaneous photo. Each saved configuration stays in history.</p>
    {draft && <form className="grid gap-3" onSubmit={event=>{
      event.preventDefault();
      try{void update({...draft,parameters:JSON.parse(params)});}
      catch{setStatus("Generation parameters must be a JSON object.");}
    }}>
      {fields.map(([key,label])=><label key={key} className="grid gap-1">{label}
        <input required disabled={saving} className="rounded bg-neutral-800 p-2" value={draft[key]} onChange={event=>setDraft({...draft,[key]:event.target.value})}/>
      </label>)}
      <label className="grid gap-1">Generation parameters (JSON)
        <textarea disabled={saving} className="rounded bg-neutral-800 p-2 font-mono" rows={4} value={params} onChange={event=>setParams(event.target.value)}/>
      </label>
      <div><button disabled={saving} className="rounded bg-white px-4 py-2 text-black">Save and activate</button></div>
    </form>}
    {revisions.length>0 && <details className="my-3">
      <summary className="cursor-pointer">Configuration history</summary>
      <ul className="divide-y divide-neutral-800">
        {revisions.map(r=><li key={r.id} className="flex items-center justify-between gap-2 py-2">
          <div>{r.label} <span className="block text-xs text-neutral-400">{r.model} · {r.version.slice(0,12)}</span></div>
          {r.id===active ? <span className="text-sm">Active</span> :
            <button type="button" disabled={saving} className="rounded bg-neutral-800 px-2 py-1 text-sm" onClick={()=>void update({activateId:r.id})}>Activate</button>}
        </li>)}
      </ul>
    </details>}
    <p role="status">{status}</p>
  </section>;
}
