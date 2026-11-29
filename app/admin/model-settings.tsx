"use client";
import {useEffect,useState} from "react";
type Route = {provider:string; model:string};
type Settings = {routes:Record<string, Route>; providers:{id:string; available:boolean}[]; recommendedGrok?:string; history?:Array<Route & {id:number;task:string;replaced_at:string}>};
const labels:Record<string,string> = {direct:"Direct conversations",background:"Background activities",social:"Social conversations",memory:"Memory processing",openai:"OpenAI",xai:"xAI",hosted:"Custom hosted",self_hosted:"Self-hosted"};

function ModelSetting({task, initial, settings, reload}:{task:string; initial:Route; settings:Settings;reload:()=>void}) {
  const [route,setRoute] = useState(initial);
  const [status,setStatus] = useState("");
  const [saving,setSaving] = useState(false);
  return <form className="grid gap-3 border-b border-neutral-700 py-5" onSubmit={async event=>{
    event.preventDefault(); setSaving(true); setStatus("");
    try {
      const response=await fetch("/api/admin/models",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({task,...route})});
      if (!response.ok) throw Error((await response.json()).error || "Save failed");
      setStatus("Saved");
      reload();
    } catch(error){setStatus(error instanceof Error ? error.message : "Save failed");}
    finally {setSaving(false);}
  }}>
    <h2 className="text-lg font-semibold">{labels[task]}</h2>
    <label>Provider <select disabled={saving} className="bg-neutral-800 p-2" value={route.provider} onChange={e=>{setRoute({provider:e.target.value,model:e.target.value==="xai" ? settings.recommendedGrok ?? "" : ""});setStatus("");}}>
    {settings.providers.map(p=><option key={p.id} value={p.id} disabled={!p.available}>{labels[p.id]}{p.available ? "" : " (unconfigured)"}</option>)}</select></label>
    <label>Model ID <input disabled={saving} required maxLength={200} className="bg-neutral-800 p-2" value={route.model} onChange={e=>{setRoute({...route,model:e.target.value});setStatus("");}} /></label>
    {settings.history?.some(entry=>entry.task===task) && <details>
      <summary>Previous routes</summary>
      {settings.history.filter(entry=>entry.task===task).map(entry=><button key={entry.id} type="button" className="mr-2 block text-left underline"
        onClick={()=>setRoute({provider:entry.provider,model:entry.model})}>{entry.provider} / {entry.model} · {new Date(entry.replaced_at).toLocaleDateString()}</button>)}
    </details>}
    <div><button disabled={saving} className="rounded bg-white text-black px-4 py-2">Save</button> <span role="status">{status}</span></div>
  </form>;
}
export default function ModelSettings(){
  const [settings,setSettings]=useState<Settings>();
  const [error,setError]=useState("");
  async function load() {
    try {
      const response=await fetch("/api/admin/models",{cache:"no-store"});
      if (!response.ok) throw Error();
      setSettings(await response.json());
      setError("");
    } catch {setError("Model settings could not be loaded.");}
  }
  useEffect(()=>{void load();},[]);
  return settings ? <div>{Object.entries(settings.routes).map(([task,route])=>
    <ModelSetting key={task+":"+route.provider+":"+route.model} task={task} initial={route} settings={settings} reload={()=>void load()}/>)}</div>
    : <p role="status">{error || "Loading model settings…"}</p>;
}
