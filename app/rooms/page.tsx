"use client";

import {useEffect,useRef,useState} from "react";
import {ScreenHeader} from "../messenger-ui";

type Room={id:string;environment_id:string;participants:string[];activity:string;started_at:string};
type Place={id:string;name:string};
const characters=["erika","bella","mia"];
const title=(name:string)=>name[0].toUpperCase()+name.slice(1);

export default function Rooms(){
  const [places,setPlaces]=useState<Place[]>([]);
  const [room,setRoom]=useState<Room|null>(null);
  const [place,setPlace]=useState("");
  const [participants,setParticipants]=useState(["erika"]);
  const [activity,setActivity]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const attempt=useRef<string>(undefined);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/rooms",{signal:controller.signal,cache:"no-store"})
      .then(async response=>{if (!response.ok) throw Error();return response.json();})
      .then(({places,room})=>{setPlaces(places);setRoom(room);setPlace(places[0]?.id ?? "");})
      .catch(()=>{if (!controller.signal.aborted) setError("Rooms couldn’t load.");});
    return ()=>controller.abort();
  },[]);
  async function submit(){
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response=await fetch("/api/rooms",{method:room ? "PATCH" : "POST",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(room ? {id:room.id} :
          {id:attempt.current ??= crypto.randomUUID(),place,participants,activity})});
      const result=await response.json();
      if (!response.ok) throw Error(result.error || "The room couldn’t update.");
      attempt.current=undefined;
      setRoom(result.room);
    } catch(err){setError(err instanceof Error ? err.message : "The room couldn’t update.");}
    finally {setBusy(false);}
  }
  return <main className="chat-shell">
    <ScreenHeader title="Rooms" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll space-y-4">
      {room ? <section className="space-y-3 rounded-2xl border border-[var(--line)] p-4">
        <h2 className="text-xl font-semibold">{places.find(item=>item.id===room.environment_id)?.name ?? "Open room"}</h2>
        <p>{room.activity}</p>
        <p>Present · {room.participants.map(title).join(", ")}</p>
        <button type="button" disabled={busy} onClick={()=>void submit()} className="rounded-xl bg-[var(--panel)] px-4 py-3">End session</button>
      </section> : <form className="space-y-4 rounded-2xl border border-[var(--line)] p-4"
        onSubmit={event=>{event.preventDefault();void submit();}}>
        <label className="block">Place
          <select value={place} onChange={event=>{attempt.current=undefined;setPlace(event.target.value);}} className="mt-1 block w-full rounded-lg bg-[var(--panel)] p-3">
            {places.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <fieldset className="flex flex-wrap gap-3"><legend>Participants</legend>
          {characters.map(name=><label key={name} className="px-2 py-2">
            <input type="checkbox" checked={participants.includes(name)} onChange={event=>{
              attempt.current=undefined;
              setParticipants(current=>event.target.checked ? [...current,name] : current.filter(item=>item!==name));
            }}/>{" "}{title(name)}
          </label>)}
        </fieldset>
        <label className="block">Activity
          <input value={activity} maxLength={180} onChange={event=>{attempt.current=undefined;setActivity(event.target.value);}}
            className="mt-1 block w-full rounded-lg bg-[var(--panel)] p-3"/>
        </label>
        <button type="submit" disabled={busy || !place || !participants.length || !activity.trim()}
          className="rounded-xl bg-[#2858ce] px-4 py-3 text-white disabled:opacity-50">Open room</button>
      </form>}
      {error && <p role="status">{error}</p>}
    </div>
  </main>;
}
