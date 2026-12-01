"use client";

import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ContactAvatar} from "../thread-ui";
import {MessengerIcon,ScreenHeader} from "../messenger-ui";

type Room={id:string;environment_id:string;participants:string[];activity:string;started_at:string};
type Place={id:string;name:string;description?:string};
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
  const activePlace=places.find(item=>item.id===(room?.environment_id ?? place));
  return <main className={"chat-shell grouped-screen"+(room ? " room-active" : "")}>
    <ScreenHeader large title="Rooms" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll space-y-4">
      {room ? <>
        <section className="room-scene" aria-label="Current room">
          <MessengerIcon name="location"/>
          <h2>{activePlace?.name ?? "Open room"}</h2>
          {activePlace?.description && <p>{activePlace.description}</p>}
          <p className="room-activity">{room.activity}</p>
        </section>
        <section className="room-people" aria-label="Participants present">
          <h2 className="sr-only">Present · {room.participants.map(title).join(", ")}</h2>
          {room.participants.map(name=><Link key={name} href={"/contacts?person="+name}>
            <ContactAvatar name={title(name)}/><span>{title(name)}</span>
          </Link>)}
        </section>
        <div className="room-session-actions">
          <Link href={room.participants.length===1 ? "/threads?chat="+room.participants[0] : "/threads?chat=group"}>Open Messages</Link>
          <button type="button" disabled={busy} onClick={()=>void submit()}>End session</button>
        </div>
      </> : <form className="space-y-4" onSubmit={event=>{event.preventDefault();void submit();}}>
        <fieldset><legend className="room-label">Places</legend>
          <div className="room-place-picker">
            {places.map(item=><button key={item.id} type="button" aria-pressed={place===item.id}
              onClick={()=>{attempt.current=undefined;setPlace(item.id);}}>
              <MessengerIcon name="location"/><span>{item.name}</span>
            </button>)}
          </div>
          {activePlace?.description && <p className="mt-2 text-sm text-[var(--hint)]">{activePlace.description}</p>}
        </fieldset>
        <fieldset><legend className="room-label">Participants</legend>
          <div className="room-people">{characters.map(name=><button key={name} type="button" aria-pressed={participants.includes(name)}
            onClick={()=>{attempt.current=undefined;setParticipants(current=>current.includes(name) ? current.filter(item=>item!==name) : [...current,name]);}}>
            <ContactAvatar name={title(name)}/><span>{title(name)}</span>
          </button>)}</div>
        </fieldset>
        <label className="block room-label">Activity
          <input value={activity} maxLength={180} onChange={event=>{attempt.current=undefined;setActivity(event.target.value);}}
            className="mt-1 block w-full rounded-xl bg-[var(--surface)] p-3 font-normal" placeholder="What are you doing together?"/>
        </label>
        <button type="submit" disabled={busy || !place || !participants.length || !activity.trim()}
          className="rounded-xl bg-[#2858ce] px-4 py-3 text-white disabled:opacity-50">Open room</button>
      </form>}
      {error && <p role="status">{error}</p>}
    </div>
  </main>;
}
