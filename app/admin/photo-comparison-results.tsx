"use client";
import {useEffect,useState} from "react";

type Comparison={id:string;thread:string;comparison_label:string;status:string;image_path:string|null;failure_code?:string};
type Results={comparisons:Comparison[];settings:{auto_requested_photos:boolean;photos:boolean}};
const api="/api/admin/photo-comparisons";
const labels:Record<string,string>={"everyday-v1":"Everyday iPhone v1","everyday-v2":"Everyday iPhone v2"};

export default function PhotoComparisonResults() {
  const [data,setData]=useState<Results>();
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const pending=data?.comparisons.some(row=>["queued","starting","pending"].includes(row.status)) ?? false;
  async function refresh() {
    const response=await fetch(api,{cache:"no-store"});
    if (response.ok) setData(await response.json());
    else if (response.status!==404) setError("Could not load comparison results.");
  }
  useEffect(()=>{
    void refresh().catch(()=>setError("Could not load comparison results."));
    if (!pending) return;
    const timer=setInterval(()=>void refresh().catch(()=>undefined),8000);
    return ()=>clearInterval(timer);
  },[pending]);
  if (!data && !error) return null;
  return <section className="space-y-4">
    <h3 className="text-lg font-semibold">Controlled photo comparisons</h3>
    {data && <>
      <label className="flex items-center gap-3">
        <input type="checkbox" checked={data.settings.auto_requested_photos} disabled={saving} onChange={async event=>{
          const autoRequested=event.target.checked;
          setSaving(true);setError("");
          try {
            const response=await fetch(api,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({autoRequested})});
            if (!response.ok) throw Error();
            setData(previous=>previous && {...previous,settings:{...previous.settings,auto_requested_photos:autoRequested}});
          } catch {setError("Could not save photo authorization.");}
          finally {setSaving(false);}
        }}/>
        Automatically authorize photos I ask for in chat
      </label>
      {data.comparisons.length===0 && <p className="text-sm">No comparison photos yet.</p>}
      {["erika","bella","mia"].map(character=>{
        const rows=data.comparisons.filter(row=>row.thread===character);
        if (!rows.length) return null;
        return <div key={character}>
          <h4 className="mb-2 capitalize font-medium">{character}</h4>
          <div className="grid grid-cols-2 gap-3">
            {rows.map(row=><figure key={row.id} className="min-w-0">
              {row.status==="done" && row.image_path ?
                <a href={row.image_path}><img src={row.image_path+"?thumb=1"} loading="lazy"
                  alt={character+" "+(labels[row.comparison_label]??row.comparison_label)}
                  className="aspect-[9/16] w-full rounded-lg object-contain"/></a>
                : <p className="text-sm">{row.status==="failed" ? "Photo unavailable" : "Preparing photo…"}</p>}
              <figcaption className="text-sm">{labels[row.comparison_label]??row.comparison_label}</figcaption>
            </figure>)}
          </div>
        </div>;
      })}
    </>}
    <button type="button" onClick={()=>void refresh().catch(()=>setError("Could not load results."))} className="rounded border px-2 py-1 text-sm">Refresh comparisons</button>
    {error && <p role="status">{error}</p>}
  </section>;
}
