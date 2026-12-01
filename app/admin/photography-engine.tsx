"use client";
import {useEffect,useState} from "react";

type Revision={id:number;label:string;config:object};
type Settings={revisions:Revision[];activeId:number|null;profiles:Record<string,object>};
const api="/api/admin/photography-engine";

export default function PhotographyEngine() {
  const [settings,setSettings]=useState<Settings>();
  const [config,setConfig]=useState("{}");
  const [label,setLabel]=useState("");
  const [selected,setSelected]=useState("");
  const [character,setCharacter]=useState("erika");
  const [request,setRequest]=useState("");
  const [useGrok,setUseGrok]=useState(false);
  const [result,setResult]=useState<object>();
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);

  async function load() {
    const response=await fetch(api,{cache:"no-store"});
    if (!response.ok) throw Error("Photography engine settings are unavailable.");
    setSettings(await response.json());
  }
  useEffect(()=>{void load().catch(error=>setStatus(error.message));},[]);

  async function send(mode:string) {
    setBusy(true);
    setStatus("");
    if (mode==="preview") setResult(undefined);
    try {
      const body=mode==="activate" ? {mode,id:selected ? Number(selected) : null,confirm:true}
        : {mode,config:JSON.parse(config),label,character,request,useGrok,id:crypto.randomUUID()};
      const response=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const data=await response.json();
      if (!response.ok) throw Error(data.error);
      if (mode==="preview") {
        setResult(data);
        setStatus("Preview ready. No image was generated.");
      } else {
        await load();
        if (mode==="save") setSelected(String(data.revision.id));
        setStatus(mode==="save" ? "Draft saved." : "Active pipeline updated.");
      }
    } catch(error) {setStatus(error instanceof Error ? error.message : "Photography settings could not be updated.");}
    finally {setBusy(false);}
  }

  return <details className="my-6 rounded-xl border border-neutral-500/30 p-3">
    <summary className="font-semibold">Photography engine</summary>
    <div className="mt-4 space-y-4">
      {settings && <>
        <p className="text-sm">Active pipeline <strong>{settings.activeId ? "Revision "+settings.activeId : "Approved baseline"}</strong></p>
        <label className="grid gap-1">Version history
          <select value={selected} onChange={event=>{
            const value=event.target.value;
            setSelected(value);
            const revision=settings.revisions.find(row=>String(row.id)===value);
            setConfig(JSON.stringify(revision?.config ?? {},null,2));
          }}>
            <option value="">Approved baseline</option>
            {settings.revisions.map(revision=><option key={revision.id} value={revision.id}>{revision.label}</option>)}
          </select>
        </label>
        <button className="underline" type="button" disabled={busy} onClick={()=>{
          if (window.confirm(selected ? "Activate this experimental revision for staging photos?" : "Restore the approved staging pipeline?")) void send("activate");
        }}>{selected ? "Activate selected revision" : "Restore baseline"}</button>
        <details><summary>Default profiles and section order</summary>
          <pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(settings.profiles,null,2)}</pre>
        </details>
        <label className="grid gap-1">Profile overrides (JSON)
          <textarea rows={6} value={config} onChange={event=>setConfig(event.target.value)} className="rounded border p-2 font-mono text-sm"/>
        </label>
        <p className="text-xs">Use profiles for general settings or characters for per-character overrides. Each profile accepts order, direction and parameters.</p>
        <label className="grid gap-1">Draft name <input value={label} onChange={event=>setLabel(event.target.value)} maxLength={100}/></label>
        <button type="button" className="underline" disabled={busy || !label.trim()} onClick={()=>void send("save")}>Save draft</button>
        <label className="grid gap-1">Identity
          <select value={character} onChange={event=>setCharacter(event.target.value)}>
            <option value="erika">Erika</option><option value="bella">Bella</option><option value="mia">Mia</option>
          </select>
        </label>
        <label className="grid gap-1">Photo request
          <textarea rows={3} value={request} maxLength={1200} onChange={event=>setRequest(event.target.value)}
            placeholder="Leave blank for a preview from current character state"/>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={useGrok} onChange={event=>setUseGrok(event.target.checked)}/>Use Grok for the structured preview</label>
        <button type="button" className="underline" disabled={busy} onClick={()=>void send("preview")}>{busy ? "Working…" : "Preview without rendering"}</button>
      </>}
      <p role="status" className="text-sm">{status}</p>
      {result && <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded border p-2 text-xs">{JSON.stringify(result,null,2)}</pre>}
    </div>
  </details>;
}
