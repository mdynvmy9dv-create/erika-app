"use client";

import {useEffect,useState} from "react";
import type {MemoryCharacter} from "@/lib/character-memory";

type Row={character_id:MemoryCharacter;source_type:string;source_key:string;fingerprint:string;recollection:string;superseded_at:string|null;created_at:string};

export default function MemoryReview() {
  const [person,setPerson]=useState<MemoryCharacter>("erika");
  const [rows,setRows]=useState<Row[]>([]);
  const [draft,setDraft]=useState<Row>();
  const [replacement,setReplacement]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/admin/memory?person="+person,{signal:controller.signal,cache:"no-store"}).then(async res=>{
      if(!res.ok) throw Error();
      setRows((await res.json()).memories);
    }).catch(()=>{if(!controller.signal.aborted)setStatus("Memory records unavailable.");});
    return ()=>controller.abort();
  },[person]);
  async function save() {
    if(!draft||busy)return;
    setBusy(true);
    try{
      const response=await fetch("/api/admin/memory",{method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...draft,replacement})});
      const data=await response.json();
      if(!response.ok) throw Error(data.error);
      const refreshed=await fetch("/api/admin/memory?person="+person,{cache:"no-store"});
      if(refreshed.ok)setRows((await refreshed.json()).memories);
      setDraft(undefined);setReplacement("");setStatus("Private correction saved. Original retained.");
    }catch(error){setStatus(error instanceof Error ? error.message:"Correction unavailable.");}
    finally{setBusy(false);}
  }
  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">Memory review</h2>
    <label>Character <select disabled={busy} className="rounded bg-neutral-800 p-2" value={person} onChange={e=>{
      setPerson(e.target.value as MemoryCharacter);setRows([]);setDraft(undefined);setStatus("");
    }}><option value="erika">Erika</option><option value="bella">Bella</option><option value="mia">Mia</option></select></label>
    {status && <p role="status">{status}</p>}
    {draft && <form className="space-y-2" onSubmit={e=>{e.preventDefault();void save();}}>
      <label className="block">Correct this private memory
        <textarea className="block w-full rounded bg-neutral-800 p-2" rows={3} required maxLength={700} value={replacement}
          onChange={e=>setReplacement(e.target.value)}/>
      </label>
      <button className="rounded border px-3 py-2" disabled={busy}>Save correction</button>{" "}
      <button type="button" className="underline" onClick={()=>setDraft(undefined)}>Cancel</button>
    </form>}
    <details><summary>Recent memories and original sources</summary>
      {rows.map(row=><article key={row.source_type+":"+row.source_key+":"+row.fingerprint} className="border-b border-neutral-700 py-2">
        <p className="text-xs text-neutral-400">{row.source_type} · {new Date(row.created_at).toLocaleDateString()} {row.superseded_at && "· Superseded"}</p>
        <p>{row.recollection}</p>
        {!row.superseded_at && <button type="button" className="text-blue-400 underline" disabled={busy} onClick={()=>{setDraft(row);setReplacement(row.recollection.slice(0,700));}}>Correct memory</button>}
      </article>)}
    </details>
  </section>;
}
