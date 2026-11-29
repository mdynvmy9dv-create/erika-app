"use client";

import {useEffect,useState} from "react";
import type {VisualCandidate,VisualEnvironment} from "@/lib/visual-environments";

export default function VisualWorld() {
  const [data,setData] = useState<{environments:VisualEnvironment[];candidates:VisualCandidate[]}>();
  const [draft,setDraft] = useState<VisualEnvironment>();
  const [message,setMessage] = useState("");
  const [pending,setPending] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    fetch("/api/admin/visual-world",{cache:"no-store",signal:controller.signal})
      .then(async response=>{
        if (!response.ok) throw Error();
        setData(await response.json());
      }).catch(()=>{if (!controller.signal.aborted) setMessage("Could not load the visual world.");});
    return ()=>controller.abort();
  },[]);
  async function save() {
    if (!draft || !data || pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/admin/visual-world",{
        method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft),
      });
      const updated = await response.json();
      if (!response.ok) throw Error(updated.error);
      setData({...data,environments:data.environments.map(row=>row.id===updated.id ? updated : row)});
      setDraft(undefined);
      setMessage("Environment saved.");
    } catch(error) {
      setMessage(error instanceof Error ? error.message : "Could not save the environment.");
    } finally {setPending(false);}
  }
  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">Visual world</h2>
    {message && <p role="status">{message}</p>}
    {data && <>
      <details><summary className="cursor-pointer">Recurring locations</summary>
        {data.environments.map(place=><article key={place.id} className="border-b border-neutral-700 py-3">
          <h3 className="font-semibold">{place.name}</h3>
          <p>{place.description}</p>
          <button type="button" className="mt-1 underline" disabled={pending} onClick={()=>{setDraft(place);setMessage("");}}>Edit {place.name}</button>
        </article>)}
      </details>
      {draft && <form className="space-y-2" onSubmit={event=>{event.preventDefault();void save();}}>
        <label className="block">{draft.name}
          <textarea className="block w-full rounded bg-neutral-800 p-2" required maxLength={1000} rows={4} value={draft.description}
            onChange={event=>setDraft({...draft,description:event.target.value})}/>
        </label>
        <button className="rounded border px-3 py-1" disabled={pending}>Save environment</button>{" "}
        <button type="button" className="underline" disabled={pending} onClick={()=>setDraft(undefined)}>Cancel</button>
      </form>}
      <details><summary className="cursor-pointer">Bella and Mia identity candidates</summary>
        {data.candidates.map(candidate=><article key={candidate.character_id} className="py-2">
          <h3 className="font-semibold capitalize">{candidate.character_id}</h3>
          {candidate.model ? <p>{candidate.model} · {candidate.trigger_word} · version {candidate.version?.slice(0,8)} · {candidate.status==="active_solo" ? "Approved for solo photos" : "Awaiting appearance approval"}</p> : <p>Awaiting a future model</p>}
        </article>)}
      </details>
    </>}
  </section>;
}
