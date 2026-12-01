"use client";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {PhotoViewer} from "../thread-ui";
import {MessengerIcon} from "../messenger-ui";
import {worldKinds,worldPeople,worldStates,type WorldEntry,type WorldPerson} from "@/lib/shared-world";

const blank = ():WorldEntry => ({
  id:crypto.randomUUID(),revision:0,kind:"event",title:"",detail:"",state:"proposed",
  audience:["alex"],participants:[],starts_at:null,ends_at:null,source:"Owner dashboard",
});
const field="block w-full rounded-lg bg-neutral-800 p-2";
const button="rounded-lg border px-3 py-2";
const labelDate=(date:string)=>new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Los_Angeles"}).format(new Date(date));

function responseLabel(entry:WorldEntry,person:WorldPerson) {
  const response=entry.rsvps?.[person];
  if (typeof response==="object") return "proposed "+labelDate(response.starts_at);
  if (response==="tentative_defer") return "tentative";
  return response ?? (entry.audience.includes(person) ? "awaiting response" : "not informed");
}

function localInput(date:string|null) {
  if (!date) return "";
  const value=new Date(date);
  return new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

const calendarDate=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});
function dayKey(date:Date) {
  const fields=Object.fromEntries(calendarDate.formatToParts(date).map(part=>[part.type,part.value]));
  return fields.year+"-"+fields.month+"-"+fields.day;
}
const utcDate=(day:string)=>new Date(day+"T12:00:00Z");

function InlineEditor({children}:{children:ReactNode}) { return <div className="ios-group">{children}</div>; }

function CalendarSheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal();},[]);
  return <dialog ref={ref} className="room-sheet calendar-sheet" aria-labelledby="calendar-sheet-title"
    onCancel={event=>{event.preventDefault();close();}}>
    <header><h2 id="calendar-sheet-title">{title}</h2>
      <button type="button" className="glass-button" onClick={close} aria-label="Close event editor"><MessengerIcon name="close"/></button>
    </header>
    {children}
  </dialog>;
}

export default function WorldCalendar({calendar=false}:{calendar?:boolean}) {
  const [selected,setSelected]=useState(()=>dayKey(new Date()));
  const [month,setMonth]=useState(()=>dayKey(new Date()).slice(0,7));
  const [entries,setEntries]=useState<WorldEntry[]>([]);
  const [history,setHistory]=useState<WorldEntry[]>([]);
  const [draft,setDraft]=useState<WorldEntry>();
  const [status,setStatus]=useState("");
  const [photo,setPhoto]=useState("");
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
  const monthStart=utcDate(month+"-01");
  const monthDays=new Date(Date.UTC(monthStart.getUTCFullYear(),monthStart.getUTCMonth()+1,0)).getUTCDate();
  const agenda=calendar ? ordered.filter(entry=>entry.starts_at && dayKey(new Date(entry.starts_at))===selected) : ordered;
  const marked=new Set(ordered.flatMap(entry=>entry.starts_at ? [dayKey(new Date(entry.starts_at))] : []));
  function moveMonth(offset:number) {
    const next=new Date(Date.UTC(monthStart.getUTCFullYear(),monthStart.getUTCMonth()+offset,1,12));
    const day=next.toISOString().slice(0,10);
    setMonth(day.slice(0,7));
    setSelected(day);
  }
  const closeEditor=()=>{if (!busy) setDraft(undefined);};
  const DraftSurface=calendar ? CalendarSheet : InlineEditor;
  return <section className="space-y-3">
    {calendar && <section aria-label="Month view" className="ios-group">
      <div className="calendar-heading">
        <button type="button" aria-label="Previous month" onClick={()=>moveMonth(-1)}>‹</button>
        <h2>{new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric",timeZone:"UTC"}).format(monthStart)}</h2>
        <button type="button" aria-label="Next month" onClick={()=>moveMonth(1)}>›</button>
      </div>
      <div className="calendar-grid">{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(day=><span key={day}>{day}</span>)}
        {Array.from({length:monthStart.getUTCDay()},(_,index)=><span key={"blank"+index}/>)}
        {Array.from({length:monthDays},(_,index)=>{
          const day=month+"-"+String(index+1).padStart(2,"0");
          return <button key={day} type="button" aria-pressed={day===selected} onClick={()=>setSelected(day)}
            aria-label={day+(marked.has(day) ? ", has events" : "")}>{index+1}{marked.has(day) && <i aria-hidden="true"/>}</button>;
        })}
      </div>
    </section>}
    <h2 className="text-xl font-semibold">{calendar ? new Intl.DateTimeFormat("en-US",{weekday:"long",month:"short",day:"numeric",timeZone:"UTC"}).format(utcDate(selected)) : "World calendar and records"}</h2>
    <div className="flex flex-wrap items-end gap-2">
      <label>View as<select className={field} value={person} onChange={e=>setPerson(e.target.value as WorldPerson|"all")}>
        <option value="all">Owner · all records</option>{worldPeople.map(value=><option key={value}>{value}</option>)}
      </select></label>
      <button type="button" className={button} disabled={busy} onClick={()=>{setDraft({...blank(),...(calendar ? {starts_at:utcDate(selected).toISOString()} : {})});setHistory([]);}}>{calendar ? "Add event" : "Add record"}</button>
    </div>
    {status && <p role="status">{status}</p>}
    {draft && <DraftSurface title={draft.revision ? "Edit event" : "New event"} close={closeEditor}>
      <form className="user-form calendar-editor grid gap-3" onSubmit={event=>{event.preventDefault();void save();}}>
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
        <select className={field} value={typeof draft.rsvps?.alex==="string" ? draft.rsvps.alex : ""} onChange={e=>{
          const {alex: _previous,...others}=draft.rsvps??{};
          const response=e.target.value;
          setDraft({...draft,rsvps:response==="accepted" || response==="declined" ? {...others,alex:response}:others});
        }}><option value="">Awaiting response</option><option value="accepted">Accepted</option><option value="declined">Declined</option></select>
      </label>}
      {draft.kind==="event" && <label>Private album photos (one app photo path per line)
        <textarea className={field} value={draft.photo_paths?.join("\n")??""} onChange={e=>setDraft({...draft,photo_paths:e.target.value.split("\n")})}
          placeholder="/api/photos/example.webp"/>
      </label>}
      <div><button className={button} disabled={busy}>Save revision</button>{" "}<button type="button" className={button} onClick={closeEditor}>Cancel</button></div>
      </form>
    </DraftSurface>}
    {agenda.length===0 && <p>{calendar ? "No events scheduled." : "No records in this view."}</p>}
    {agenda.map(entry=><article key={entry.id} className={calendar ? "ios-group" : "rounded-xl bg-neutral-900 p-3"}>
      <p className="text-sm text-blue-400">{entry.starts_at ? labelDate(entry.starts_at) : entry.kind} · {entry.state}</p>
      <h3 className="font-semibold">{entry.title}</h3>
      {entry.detail && <p className="whitespace-pre-wrap">{entry.detail}</p>}
      <p className="text-xs text-neutral-400">Known by {entry.audience.join(", ")} · Revision {entry.revision}</p>
      {!!entry.photo_paths?.length && <details><summary className="cursor-pointer text-blue-400">Event album · {entry.photo_paths.length}</summary>
        <div className="calendar-album grid grid-cols-3 gap-2 py-2">{entry.photo_paths.map((path,index)=><button key={path+index}
          type="button" onClick={()=>setPhoto(path)} aria-label={entry.title+" photo "+(index+1)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={path+"?thumb=1"} alt="" className="aspect-square w-full rounded-lg object-cover" loading="lazy"/>
        </button>)}</div>
      </details>}
      {entry.participants.length>0 && <p className="text-sm">{entry.participants.map(person=>person+" · "+responseLabel(entry,person)).join(" / ")}</p>}
      <button type="button" className="mr-3 underline" onClick={()=>{setDraft(entry);setHistory([]);}}>Edit</button>
      <button type="button" className="underline" onClick={()=>void refresh(entry.id).catch(()=>setStatus("History unavailable."))}>History</button>
      {history[0]?.id===entry.id && <ul className="space-y-1 py-2">{history.map(old=><li key={old.revision}>
        Revision {old.revision} · {old.state} · {old.title} · known by {old.audience.join(", ")}
        {old.starts_at && <p>{labelDate(old.starts_at)}</p>}{old.detail && <p>{old.detail}</p>}
      </li>)}</ul>}
    </article>)}
    {photo && <PhotoViewer src={photo} close={()=>setPhoto("")}/>}
  </section>;
}
