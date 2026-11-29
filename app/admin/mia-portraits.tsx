"use client";
import {useEffect,useState} from "react";
import {PhotoViewer,invalidateMiaAvatar} from "../thread-ui";
import {photoPath} from "@/lib/photo-access";

type Selection = {candidates:{name:string;title:string}[];selected:string|null};

export default function MiaPortraits() {
  const [selection,setSelection]=useState<Selection>();
  const [unavailable,setUnavailable]=useState(false);
  const [loadingError,setLoadingError]=useState("");
  const [message,setMessage]=useState("");
  const [preview,setPreview]=useState("");
  const [pending,setPending]=useState("");
  const [failed,setFailed]=useState<string[]>([]);
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    async function load() {
      try {
        const response=await fetch("/api/admin/mia-portrait",{cache:"no-store",signal:controller.signal});
        if (response.status===404) {setUnavailable(true);return;}
        if (!response.ok) throw Error(response.status===401 ? "Sign in again to see Mia’s portraits." : "Mia’s portraits could not load.");
        setSelection(await response.json());
      } catch(error) {
        if (!controller.signal.aborted) setLoadingError(error instanceof Error ? error.message : "Mia’s portraits could not load.");
      }
    }
    void load();
    return ()=>controller.abort();
  },[attempt]);

  async function choose(filename:string) {
    setPending(filename);
    setMessage("");
    try {
      const response=await fetch("/api/admin/mia-portrait",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filename}),
      });
      if (response.status===401) throw Error("Sign in again to select a portrait.");
      const result=await response.json();
      if (!response.ok) throw Error(result.error);
      setSelection(previous=>previous && {...previous,selected:result.selected});
      invalidateMiaAvatar();
      setMessage("Mia’s contact portrait was saved.");
    } catch(error) {
      setMessage(error instanceof Error ? error.message : "The portrait could not be selected.");
    } finally {
      setPending("");
    }
  }

  if (unavailable) return null;
  return <section aria-labelledby="mia-portrait-heading" className="space-y-3">
    <h3 id="mia-portrait-heading" className="text-lg font-semibold">Mia’s contact portrait</h3>
    {loadingError ? <div role="status">
      <p>{loadingError}</p>
      <button type="button" className="underline" onClick={()=>{setLoadingError("");setAttempt(value=>value+1);}}>Try again</button>
      {" · "}<a className="underline" href="/sign-in?next=%2Fadmin%2Fstudio">Sign in</a>
    </div> : !selection && <p role="status">Loading portraits…</p>}
    {selection && <div className="grid grid-cols-2 gap-3">
      {selection.candidates.map(candidate=>{
        const src=photoPath(candidate.name);
        const selected=selection.selected===candidate.name;
        return <figure key={candidate.name} className="min-w-0 space-y-2">
          {failed.includes(candidate.name) ?
            <button type="button" className="aspect-[2/3] w-full rounded-xl border px-2 text-sm"
              onClick={()=>setFailed(previous=>previous.filter(name=>name!==candidate.name))}>Retry {candidate.title}</button> :
            <button type="button" aria-label={"View "+candidate.title} className="block w-full" onClick={()=>setPreview(src)}>
              <img src={src+"?thumb=1"} alt={candidate.title} width={224} height={336}
                className="aspect-[2/3] w-full rounded-xl bg-[var(--surface)] object-contain"
                onError={()=>setFailed(previous=>[...previous,candidate.name])}/>
            </button>}
          <figcaption>{candidate.title}</figcaption>
          <button type="button" disabled={selected || !!pending || failed.includes(candidate.name)}
            className="rounded-lg border px-2 py-2 text-sm" onClick={()=>void choose(candidate.name)}>
            {selected ? "Selected" : pending===candidate.name ? "Saving…" : "Use as contact photo"}
          </button>
        </figure>;
      })}
    </div>}
    {message && <p role="status">{message}</p>}
    {preview && <PhotoViewer src={preview} close={()=>setPreview("")}/>}
  </section>;
}
