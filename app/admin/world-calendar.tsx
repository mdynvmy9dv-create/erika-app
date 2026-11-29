"use client";

import {useEffect,useState} from "react";
import {worldKinds,worldPeople,worldStates,type WorldEntry,type WorldPerson} from "@/lib/shared-world";

const blank = ():WorldEntry => ({
  id:crypto.randomUUID(),revision:0,kind:"event",title:"",detail:"",state:"proposed",
  audience:["alex"],participants:[],starts_at:null,ends_at:null,source:"Owner dashboard",
});
const field="block w-full rounded-lg bg-neutral-800 p-2";
const button="rounded-lg border px-3 py-2";
const labelDate=(date:string)=>new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Los_Angeles"}).format(new Date(date));

function localInput(date:string|null) {
  if (!date) return "";
  const value=new Date(date);
  return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export default function WorldCalendar() {
  const [entries,setEntries]=useState<WorldEntry[]>([]);
  const [history,setHistory]=useState<WorldEntry[]>([]);
  const [draft,setDraft]=useState<WorldEntry>();
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [person,setPerson]=useState<WorldPerson|"all">("all");
  async function refresh(id?:string) {
    const response=await fetch("/api/admin/world"+(id ? "?id="+id : ""),{cache:"no-store"});
    if (!response.ok) throw Error("Could not load world records.");
    const data=await response.json();
    if(id) setHistory(data.entries); else setEntries(data.entries);
  }
  useEffect(()=>{void refresh().catch(()=>setStatus("Could not load world records."));},[]);
  async function save() {
    if(!draft || busy) return;
    setBusy(true);
    try {
      const res=await fetch("/api/admin/world",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({...draft,photo_paths:draft.photo_paths?.map(path=>path.trim()).filter(Boolean)})});
      const data=await res.json();
      if(!res.ok) throw Error(data.error);
      await refresh();
      setDraft(undefined);
      setHistory([]);
      setStatus(data.conflicts.length ? "Saved. Conflicts with "+data.conflicts.map((item:{title:string})=>item.title).join(", ")+".":"World record saved.");
    } catch(error) {setStatus(error instanceof Error ? error.message : "Could not save.");}
    finally {setBusy(false);}
  }
  const shown=entries.filter(entry=>person==="all" || entry.audience.includes(person));
  const ordered=[...shown].sort((a,b)=>(a.starts_at??"9999").localeCompare(b.starts_at??"9999"));
  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">World calendar and records</h2>
    <div className="flex flex-wrap items-end gap-2">
      <label>View as<select className={field} value={person} onChange={e=>setPerson(e.target.value as WorldPerson|"all")}>
        <option value="all">Owner · all records</option>{worldPeople.map(value=><option key={value}>{value}</option>)}
      </select></label>
      <button type="button" className={button} disabled={busy} onClick={()=>{setDraft(blank());setHistory([]);}}>Add record</button>
    </div>
    {status && <p role="status">{status}</p>}
    {draft && <form className="grid gap-2 rounded-xl border border-neutral-700 p-3" onSubmit={event=>{event.preventDefault();void save();}}>
      <div className="grid grid-cols-2 gap-2">
        <label>Kind<select className={field} value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value as WorldEntry["kind"],repeat_interval:null,action:null})}>{worldKinds.map(kind=><option key={kind}>{kind}</option>)}</select></label>
        <label>Status<select className={field} value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value as WorldEntry["state"]})}>{worldStates.map(state=><option key={state}>{state}</option>)}</select></label>
      </div>
      <label>Organizer<select className={field} value={draft.organizer??""} onChange={e=>setDraft({...draft,organizer:(e.target.value as WorldPerson)||null})}>
        <option value="">None</option>{draft.audience.map(value=><option key={value}>{value}</option>)}
      </select></label>
      {draft.kind==="event" && <label>Repeat<select className={field} value={draft.repeat_interval??""}
        onChange={e=>setDraft({...draft,repeat_interval:(e.target.value as WorldEntry["repeat_interval"])||null})}>
        <option value="">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option>
      </select></label>}
      {draft.kind==="commitment" && <label><input type="checkbox" checked={draft.action==="send_follow_up"}
        onChange={e=>setDraft({...draft,action:e.target.checked ? "send_follow_up":null})}/> Send an in-app follow-up when due</label>}
      <label>Title<input className={field} required maxLength={140} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <label>Details<textarea className={field} maxLength={1200} value={draft.detail} onChange={e=>setDraft({...draft,detail:e.target.value})}/></label>
      <div className="grid gap-2 sm:grid-cols-2">{(["starts_at","ends_at"] as const).map(key=><label key={key}>{key==="starts_at" ? "Starts (device time)" : "Ends (device time)"}
        <input type="datetime-local" className={field} value={localInput(draft[key])} onChange={e=>setDraft({...draft,[key]:e.target.value ? new Date(e.target.value).toISOString() : null})}/>
      </label>)}</div>
      {(["audience","participants"] as const).map(key=><fieldset key={key}>
        <legend>{key==="audience" ? "Who knows about this" : "Participants"}</legend>
        {worldPeople.map(value=><label className="mr-3 capitalize" key={value}><input type="checkbox" checked={draft[key].includes(value)}
          onChange={e=>setDraft({...draft,[key]:e.target.checked ? [...draft[key],value] : draft[key].filter(old=>old!==value)})}/> {value}</label>)}
      </fieldset>)}
      {draft.participants.includes("alex") && draft.audience.includes("alex") && <label>Alex’s RSVP
        <select className={field} value={draft.rsvps?.alex??""} onChange={e=>{
          const {alex: _previous,...others}=draft.rsvps??{};
          const response=e.target.value;
          setDraft({...draft,rsvps:response==="accepted" || response==="declined" ? {...others,alex:response}:others});
        }}><option value="">Awaiting response</option><option value="accepted">Accepted</option><option value="declined">Declined</option></select>
      </label>}
      {draft.kind==="event" && <label>Private album photos (one app photo path per line)
        <textarea className={field} value={draft.photo_paths?.join("\n")??""} onChange={e=>setDraft({...draft,photo_paths:e.target.value.split("\n")})}
          placeholder="/api/photos/example.webp"/>
      </label>}
      <div><button className={button} disabled={busy}>Save revision</button>{" "}<button type="button" className={button} onClick={()=>setDraft(undefined)}>Cancel</button></div>
    </form>}
    {ordered.length===0 && <p>No records in this view.</p>}
    {ordered.map(entry=><article key={entry.id} className="rounded-xl bg-neutral-900 p-3">
      <p className="text-sm text-blue-400">{entry.starts_at ? labelDate(entry.starts_at) : entry.kind} · {entry.state}</p>
      <h3 className="font-semibold">{entry.title}</h3>
      {entry.detail && <p className="whitespace-pre-wrap">{entry.detail}</p>}
      <p className="text-xs text-neutral-400">Known by {entry.audience.join(", ")} · Revision {entry.revision}</p>
      {!!entry.photo_paths?.length && <details><summary className="cursor-pointer text-blue-400">Event album · {entry.photo_paths.length}</summary>
        <div className="grid grid-cols-2 gap-2 py-2">{entry.photo_paths.map((path,index)=><a key={path+index} href={path} className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={path} alt={entry.title+" photo "+(index+1)} className="aspect-square w-full rounded-lg object-cover" loading="lazy"/>
        </a>)}</div>
      </details>}
      {entry.participants.length>0 && <p className="text-sm">{entry.participants.map(person=>person+" · "+(entry.rsvps?.[person]??(entry.audience.includes(person) ? "awaiting response":"not informed"))).join(" / ")}</p>}
      <button type="button" className="mr-3 underline" onClick={()=>{setDraft(entry);setHistory([]);}}>Edit</button>
      <button type="button" className="underline" onClick={()=>void refresh(entry.id).catch(()=>setStatus("History unavailable."))}>History</button>
      {history[0]?.id===entry.id && <ul className="space-y-1 py-2">{history.map(old=><li key={old.revision}>
        Revision {old.revision} · {old.state} · {old.title} · known by {old.audience.join(", ")}
        {old.starts_at && <p>{labelDate(old.starts_at)}</p>}{old.detail && <p>{old.detail}</p>}
      </li>)}</ul>}
    </article>)}
  </section>;
}
