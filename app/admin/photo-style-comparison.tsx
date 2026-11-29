"use client";
import {useEffect,useState} from "react";
import {cameraModes,framings,photoStyles,type PhotoStyle} from "@/lib/phone-photography";

type Library={active:PhotoStyle;history:{style:PhotoStyle;changed_at:string}[]};
type Preview={baseline:string;v1:string;v2:string;settings:Record<string,unknown>};

export default function PhotoStyleComparison({character,settings}:{character:string;settings:Record<string,string>}) {
  const [library,setLibrary]=useState<Library>();
  const [prompt,setPrompt]=useState("");
  const [scene,setScene]=useState("");
  const [outfit,setOutfit]=useState("");
  const [camera,setCamera]=useState("front");
  const [framing,setFraming]=useState("waist-up");
  const [subject,setSubject]=useState("character");
  const [preview,setPreview]=useState<Preview>();
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);

  async function load() {
    const response=await fetch("/api/admin/photo-style",{cache:"no-store"});
    if (response.ok) setLibrary(await response.json());
  }
  useEffect(()=>{void load().catch(()=>setStatus("Style history couldn’t load."));},[]);

  async function compare() {
    setBusy(true);
    setStatus("");
    setPreview(undefined);
    try {
      const parameters=Object.fromEntries(Object.entries(settings).filter(([,v])=>v!=="")
        .map(([key,v])=>[key,key==="aspect_ratio" ? v : Number(v)]));
      const response=await fetch("/api/admin/appearance",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({mode:"compare-styles",character,prompt,scene,outfit,camera,framing,subject,parameters})});
      const result=await response.json();
      if (!response.ok) throw Error(result.error);
      setPreview(result);
    } catch(error) {
      setStatus(error instanceof Error ? error.message : "Prompt comparison unavailable.");
    } finally {setBusy(false);}
  }

  async function activate(style:PhotoStyle) {
    setBusy(true);
    setStatus("");
    try {
      const response=await fetch("/api/admin/photo-style",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({style})});
      if (!response.ok) throw Error();
      await load();
      setStatus(photoStyles[style].name+" is now active.");
    } catch {setStatus("Couldn’t update the active style.");}
    finally {setBusy(false);}
  }

  return <section className="space-y-3">
    <h3 className="text-lg font-semibold">Photography styles</h3>
    {library && <p>Active style · {photoStyles[library.active].name}</p>}
    <form className="grid gap-2" onSubmit={event=>{event.preventDefault();void compare();}}>
      <label>Photo request<input required maxLength={2000} value={prompt} className="block w-full rounded border p-2"
        onChange={event=>setPrompt(event.target.value)}/></label>
      <label>Setting<input maxLength={400} value={scene} className="block w-full rounded border p-2"
        onChange={event=>setScene(event.target.value)}/></label>
      <label>Outfit<input maxLength={400} value={outfit} className="block w-full rounded border p-2"
        onChange={event=>setOutfit(event.target.value)}/></label>
      <div className="grid grid-cols-3 gap-2">
        <label>Camera<select value={camera} onChange={event=>setCamera(event.target.value)} className="block w-full rounded border p-2">
          {cameraModes.map(mode=><option key={mode}>{mode}</option>)}
        </select></label>
        <label>Framing<select value={framing} onChange={event=>setFraming(event.target.value)} className="block w-full rounded border p-2">
          {framings.map(frame=><option key={frame}>{frame}</option>)}
        </select></label>
        <label>Subject<select value={subject} onChange={event=>setSubject(event.target.value)} className="block w-full rounded border p-2">
          <option value="character">Character</option><option value="surroundings">Surroundings</option>
        </select></label>
      </div>
      <button type="submit" disabled={busy} className="w-fit rounded border px-3 py-2">Compare prompts</button>
    </form>
    {preview && <>
      <details><summary>Previous prompt construction</summary><p className="break-words p-2 text-sm">{preview.baseline}</p></details>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["everyday-v1","everyday-v2"] as const).map((style,index)=><div key={style} className="min-w-0 rounded border p-3">
          <h4 className="font-medium">{photoStyles[style].name}</h4>
          <p className="mt-2 break-words text-sm">{index===0 ? preview.v1 : preview.v2}</p>
          {library && <button type="button" disabled={busy || style===library.active} className="mt-2 rounded border px-2 py-1 text-sm"
            onClick={()=>void activate(style)}>{style===library.active ? "Active" : library.history.some(row=>row.style===style) ? "Restore this style" : "Approve this style"}</button>}
        </div>)}
      </div>
      <details><summary>Shared preview settings</summary><pre className="whitespace-pre-wrap break-words p-2 text-sm">{JSON.stringify(preview.settings,null,2)}</pre></details>
    </>}
    {library && <details><summary>Style history</summary><ul>{library.history.map((row,index)=><li key={index}>
      {photoStyles[row.style].name} · {new Date(row.changed_at).toLocaleString()}
    </li>)}</ul></details>}
    {status && <p role="status">{status}</p>}
  </section>;
}
