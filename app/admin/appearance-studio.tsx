"use client";
import Image from "next/image";
import PhotoComparisonResults from "./photo-comparison-results";
import PhotoStyleComparison from "./photo-style-comparison";
import MiaPortraits from "./mia-portraits";
import {miaPortraitName} from "@/lib/appearance-gallery";
import {useEffect,useState} from "react";

export default function AppearanceStudio() {
  const [character,setCharacter] = useState("erika");
  const [group,setGroup] = useState<"pair"|"trio">("pair");
  const [prompt,setPrompt] = useState("");
  const [settings,setSettings] = useState({seed:"",lora_scale:"",guidance_scale:"",num_inference_steps:"",aspect_ratio:""});
  const fields = [
    {key:"seed",label:"Seed",min:0,max:2147483647,step:1},
    {key:"lora_scale",label:"LoRA scale",min:0,max:2,step:0.1},
    {key:"guidance_scale",label:"Guidance",min:0,max:10,step:0.1},
    {key:"num_inference_steps",label:"Inference steps",min:1,max:50,step:1},
  ] as const;
  const [reference,setReference] = useState<File>();
  const [referenceUrl,setReferenceUrl] = useState("");
  const [referenceLabel,setReferenceLabel] = useState("");
  const [references,setReferences] = useState<{filename:string;label:string}[]>([]);
  async function loadReferences() {
    const res=await fetch("/api/admin/photo-references",{cache:"no-store"});
    if (!res.ok) throw Error("Reference list unavailable.");
    const rows:{filename:string;label:string}[]=(await res.json()).references;
    setReferences(rows.filter(row=>!miaPortraitName(row.filename)));
  }
  useEffect(()=>{void loadReferences().catch(()=>undefined);},[]);
  useEffect(()=>{
    if (!reference) {setReferenceUrl("");return;}
    const url=URL.createObjectURL(reference);
    setReferenceUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[reference]);
  const [result,setResult] = useState("");
  const [busy,setBusy] = useState(false);
  async function preview() {
    setBusy(true);
    setResult("");
    try {
      const response = await fetch("/api/admin/appearance",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({character,prompt,parameters:Object.fromEntries(Object.entries(settings).filter(([,value])=>value!=="").map(([key,value])=>[key,key==="aspect_ratio" ? value : Number(value)]))})});
      const data = await response.json();
      setResult(response.ok ? JSON.stringify(data,null,2) : data.error);
    } catch {setResult("Preview unavailable.");} finally {setBusy(false);}
  }
  async function saveReference() {
    if (!reference || !referenceLabel.trim()) return;
    setBusy(true);
    try {
      const data=new FormData();
      data.set("image",reference);
      data.set("label",referenceLabel);
      const response=await fetch("/api/admin/photo-references",{method:"POST",body:data});
      if (!response.ok) throw Error((await response.json()).error);
      await loadReferences();
      setReference(undefined);
      setReferenceLabel("");
      setResult("Reference saved privately.");
    } catch(error) {setResult(error instanceof Error ? error.message : "Could not save reference.");}
    finally {setBusy(false);}
  }
  async function previewDailyPhoto(character:"bella"|"mia") {
    setBusy(true);
    setResult("");
    try {
      const response=await fetch("/api/admin/appearance",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({mode:character+"-spontaneous-preview"})});
      const data=await response.json();
      setResult(response.ok ? JSON.stringify(data,null,2) : data.error);
    } catch {setResult("Daily photo preview is unavailable.");}
    finally {setBusy(false);}
  }
  async function previewGroup() {
    setBusy(true);
    setResult("");
    try {
      const characters = group === "trio" ? ["erika","bella","mia"] : ["erika","bella"];
      const response = await fetch("/api/admin/group-photo-plan",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({characters,scene:prompt})});
      const data = await response.json();
      setResult(response.ok ? JSON.stringify(data,null,2) : data.error);
    } catch {setResult("Group plan unavailable.");} finally {setBusy(false);}
  }
  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">Appearance studio</h2>
    <a className="block text-blue-400 underline" href="/admin/appearance-gallery">Open private review gallery</a>
    <MiaPortraits/>
    <form className="grid gap-2" onSubmit={event=>{event.preventDefault();void preview();}}>
      <label>Character <select className="bg-neutral-800 p-2" value={character} onChange={event=>setCharacter(event.target.value)}>
        <option value="erika">Erika V2</option><option value="bella">Bella solo</option><option value="mia">Mia V1</option>
      </select></label>
      <label>Prompt<textarea required className="block w-full rounded bg-neutral-800 p-2" maxLength={2000} rows={3}
        value={prompt} onChange={event=>setPrompt(event.target.value)}/></label>
      <div className="grid grid-cols-2 gap-2">
        {fields.map(field=><label key={field.key}>{field.label}
          <input className="block w-full bg-neutral-800 p-2" type="number" min={field.min} max={field.max} step={field.step}
            value={settings[field.key]} placeholder={field.key==="seed" ? "Random" : "Model default"}
            onChange={event=>setSettings({...settings,[field.key]:event.target.value})}/>
        </label>)}
        <label>Aspect ratio<select className="block w-full bg-neutral-800 p-2" value={settings.aspect_ratio}
          onChange={event=>setSettings({...settings,aspect_ratio:event.target.value})}>
          <option value="">Model default</option><option>9:16</option><option>1:1</option><option>16:9</option>
        </select></label>
      </div>
      <button className="w-fit rounded border px-3 py-2" disabled={busy}>Preview request</button>
      <div className="flex items-center gap-2">
        <select aria-label="Group size" className="bg-neutral-800 p-2" value={group} onChange={event=>setGroup(event.target.value as "pair"|"trio")}>
          <option value="pair">Erika and Bella</option><option value="trio">Erika, Bella and Mia</option>
        </select>
        <button type="button" className="rounded border px-3 py-2" disabled={busy || !prompt.trim()} onClick={()=>void previewGroup()}>Plan group photo</button>
      </div>
    </form>
    <button type="button" className="rounded border px-3 py-2" disabled={busy} onClick={()=>void previewDailyPhoto("bella")}>Preview Bella’s daily photo request</button>{" "}
    <button type="button" className="rounded border px-3 py-2" disabled={busy} onClick={()=>void previewDailyPhoto("mia")}>Preview Mia’s daily photo request</button>
    <label className="block">Reference image preview
      <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block max-w-full" onChange={event=>{
        const image=event.target.files?.[0];
        if (!image) return;
        if (!["image/jpeg","image/png","image/webp"].includes(image.type) || image.size>3_000_000) {
          setResult("Choose a JPEG, PNG, or WebP up to 3 MB."); return;
        }
        setReference(image);
      }}/>
    </label>
    {referenceUrl && <figure>
      <Image unoptimized src={referenceUrl} alt="Local reference preview" width={180} height={180} className="max-h-44 w-auto rounded-lg object-contain"/>
      <figcaption className="text-sm">Local preview · {reference?.name}</figcaption>
      <label className="block">Reference name<input maxLength={120} className="mt-1 rounded bg-neutral-800 p-2" value={referenceLabel} onChange={event=>setReferenceLabel(event.target.value)}/></label>
      <button type="button" className="mt-2 rounded border px-3 py-2" disabled={busy || !referenceLabel.trim()} onClick={()=>void saveReference()}>Save private reference</button>
    </figure>}
    {references.length>0 && <details><summary>Saved private references</summary>
      <ul>{references.map(item=><li key={item.filename}><a className="underline" href={"/api/photos/"+item.filename}>{item.label}</a></li>)}</ul>
    </details>}
    <PhotoComparisonResults/>
    <PhotoStyleComparison character={character} settings={settings}/>
    {result && <pre role="status" className="whitespace-pre-wrap break-words rounded bg-neutral-900 p-3 text-xs">{result}</pre>}
    <div className="grid grid-cols-2 gap-3">
      {[
        {label:"Erika control portrait",src:"/api/photos/appearance-review-erika-2e2bb886.webp"},
        {label:"Erika and Bella pair test · identity overlap",src:"/api/photos/appearance-review-pair-2e2bb886.webp"},
        {label:"Bella solo control",src:"/api/photos/authorized-review-bella_solo-61918d47.webp"},
        {label:"Room baseline",src:"/api/photos/authorized-review-room_baseline-2e2bb886.webp"},
        {label:"Room with reference",src:"/api/photos/authorized-review-room_conditioned-2e2bb886.webp"},
      ].map(photo=><figure key={photo.src}>
        <a href={photo.src}><Image unoptimized width={224} height={320} src={photo.src} alt={photo.label}
          className="aspect-[7/10] w-full rounded-xl bg-neutral-900 object-contain"/></a>
        <figcaption className="mt-1 text-sm">{photo.label}</figcaption>
      </figure>)}
    </div>
  </section>;
}
