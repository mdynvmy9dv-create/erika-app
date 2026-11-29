"use client";
import { useEffect, useState } from "react";
import LifeActivity from "./life-activity";
import KindroidArchive from "./kindroid-archive";
import VisualWorld from "./visual-world";
import WorldCalendar from "./world-calendar";
import MemoryReview from "./memory-review";
import AppearanceStudio from "./appearance-studio";
import WardrobeSettings from "./wardrobe-settings";
import PhotoModel from "./photo-model";
import CompanionDelivery from "./companion-delivery";
import PushSettings from "./push-settings";
import CompanionProfileSettings from "./companion-profile";
type Route = {provider:string; model:string};
type Settings = {routes:Record<string, Route>; providers:{id:string; available:boolean}[]};
const labels:Record<string,string> = {direct:"Direct conversations",background:"Background activities",social:"Social conversations",memory:"Memory processing",openai:"OpenAI",xai:"xAI",hosted:"Custom hosted",self_hosted:"Self-hosted"};

function ModelSetting({task, initial, providers}:{task:string; initial:Route; providers:Settings["providers"]}) {
  const [route,setRoute] = useState(initial);
  const [status,setStatus] = useState("");
  const [saving,setSaving] = useState(false);
  return <form className="grid gap-3 border-b border-neutral-700 py-5" onSubmit={async event=>{
    event.preventDefault(); setSaving(true); setStatus("");
    try {
      const response=await fetch("/api/admin/models",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({task,...route})});
      if (!response.ok) throw Error((await response.json()).error || "Save failed");
      setStatus("Saved");
    } catch(error){setStatus(error instanceof Error ? error.message : "Save failed");}
    finally {setSaving(false);}
  }}>
    <h2 className="text-lg font-semibold">{labels[task]}</h2>
    <label>Provider <select disabled={saving} className="bg-neutral-800 p-2" value={route.provider} onChange={e=>{setRoute({provider:e.target.value,model:""});setStatus("");}}>
    {providers.map(p=><option key={p.id} value={p.id} disabled={!p.available}>{labels[p.id]}{p.available ? "" : " (unconfigured)"}</option>)}</select></label>
    <label>Model ID <input disabled={saving} required maxLength={200} className="bg-neutral-800 p-2" value={route.model} onChange={e=>{setRoute({...route,model:e.target.value});setStatus("");}} /></label>
    <div><button disabled={saving} className="rounded bg-white text-black px-4 py-2">Save</button> <span role="status">{status}</span></div>
  </form>;
}
export default function Admin(){
  const [settings,setSettings]=useState<Settings>();
  const [error,setError]=useState("");
  useEffect(()=>{fetch("/api/admin/models",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();setSettings(await r.json());}).catch(()=>setError("Model settings could not be loaded."));},[]);
  return <main className="min-h-screen bg-black text-white px-6 py-8"><div className="mx-auto max-w-xl"><a href="/">Back to chat</a><h1 className="text-3xl font-semibold mt-6">Model settings</h1>
    {settings ? Object.entries(settings.routes).map(([task,route])=><ModelSetting key={task} task={task} initial={route} providers={settings.providers}/>) : <p role="status">{error || "Loading model settings…"}</p>}
    <CompanionProfileSettings />
    <LifeActivity />
    <KindroidArchive />
    <PhotoModel />
    <VisualWorld />
    <WorldCalendar />
    <MemoryReview />
    <AppearanceStudio />
    <WardrobeSettings />
    <CompanionDelivery />
    <PushSettings />
  </div></main>;
}
