"use client";

import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ContactAvatar} from "../thread-ui";
import {MessengerIcon,ScreenHeader} from "../messenger-ui";

type Room={id:string;environment_id:string;participants:string[];activity:string;started_at:string};
type Place={id:string;name:string;description?:string};
type Presence={places:Place[];room:Room|null};
const characters=["erika","bella","mia"];
const title=(name:string)=>name[0].toUpperCase()+name.slice(1);
const startedLabel=new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"});

export default function Rooms(){
  const [presence,setPresence]=useState<Presence>();
  const [place,setPlace]=useState("");
  const [participants,setParticipants]=useState(["erika"]);
  const [activity,setActivity]=useState("");
  const [error,setError]=useState("");
  const [loadError,setLoadError]=useState(false);
  const [busy,setBusy]=useState(false);
  const writing=useRef(false);
  const inFlight=useRef<AbortController>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const attempt=useRef<string>(undefined);
  const room=presence?.room;
  const places=presence?.places ?? [];
  const activePlace=places.find(item=>item.id===room?.environment_id);
  const draftPlace=places.find(item=>item.id===place);

  async function refresh(){
    if (writing.current || inFlight.current || document.visibilityState!=="visible") return;
    const controller=new AbortController();
    inFlight.current=controller;
    try {
      const response=await fetch("/api/rooms",{signal:controller.signal,cache:"no-store",credentials:"same-origin"});
      if (!response.ok) throw Error();
      const result:Presence=await response.json();
      if (controller.signal.aborted) return;
      setPresence(result);
      setPlace(old=>result.places.some(item=>item.id===old) ? old : result.places[0]?.id ?? "");
      setLoadError(false);
      if (result.room) dialog.current?.close();
    } catch {if (!controller.signal.aborted) setLoadError(true);}
    finally {if (inFlight.current===controller) inFlight.current=null;}
  }

  useEffect(()=>{
    void refresh();
    const update=()=>{void refresh();};
    const timer=window.setInterval(update,15000);
    document.addEventListener("visibilitychange",update);
    window.addEventListener("focus",update);
    return ()=>{
      inFlight.current?.abort();
      inFlight.current=null;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange",update);
      window.removeEventListener("focus",update);
    };
  },[]);

  async function submit(){
    if (writing.current || (!room && (!place || !participants.length || !activity.trim()))) return;
    writing.current=true;
    inFlight.current?.abort();
    inFlight.current=null;
    setBusy(true);
    setError("");
    try {
      const response=await fetch("/api/rooms",{method:room ? "PATCH" : "POST",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(room ? {id:room.id} :
          {id:attempt.current ??= crypto.randomUUID(),place,participants,activity:activity.trim()})});
      const result=await response.json();
      if (!response.ok) throw Error(result.error || "The room couldn’t update.");
      attempt.current=undefined;
      setPresence(current=>({places:current?.places ?? [],room:result.room}));
      dialog.current?.close();
      if (room) setActivity("");
    } catch(err){setError(err instanceof Error ? err.message : "The room couldn’t update.");}
    finally {writing.current=false;setBusy(false);void refresh();}
  }
  const status=room ? "Room open" : presence ? "No active room" : loadError ? "Presence unavailable" : "Checking presence…";

  return <main className="chat-shell user-surface dark-glass rooms-screen">
    <ScreenHeader large title="Rooms" back={{href:"/",label:"Back to Home Screen"}}/>
    <div className="chat-scroll rooms-scroll">
      <section className="presence-scene" data-active={!!room} aria-label="Current room">
        <span className="presence-icon"><MessengerIcon name="location"/></span>
        <p className="presence-status" data-active={!!room}><i aria-hidden="true"/>{status}</p>
        {room && <><h2>{activePlace?.name ?? "Open room"}</h2>
          <p className="presence-activity">{room.activity}</p>
          {activePlace?.description && <p className="presence-description">{activePlace.description}</p>}
          {Number.isFinite(Date.parse(room.started_at)) && <time dateTime={room.started_at}>Opened {startedLabel.format(new Date(room.started_at))}</time>}
        </>}
      </section>
      <section aria-labelledby="presence-heading">
        <h2 className="glass-section-heading" id="presence-heading">Participants</h2>
        <ul className="presence-list">
          {characters.map(name=>{
            const present=room?.participants.includes(name);
            return <li key={name}><Link href={"/contacts?person="+name}>
              <ContactAvatar name={title(name)}/>
              <span>{title(name)}<small>{!presence ? "Presence unknown" : present ? "In this room" : "Not in this room"}</small></span>
              <span className="presence-indicator" data-active={!!present} aria-hidden="true"/>
              <MessengerIcon name="next"/>
            </Link></li>;
          })}
        </ul>
      </section>
      {loadError && <p className="glass-status" role="status">{presence ? "Presence couldn’t refresh." : "Rooms couldn’t load."} <button type="button" onClick={()=>void refresh()}>Retry</button></p>}
      {error && room && <p className="glass-status" role="alert">{error}</p>}
    </div>
    <footer className="room-controls">
      {room ? <>
        <Link className="glass-primary" href={room.participants.length===1 ? "/threads?chat="+room.participants[0] : "/threads?chat=group"}>Open Messages</Link>
        <button className="glass-button" type="button" disabled={busy} onClick={()=>void submit()}>{busy ? "Ending…" : "End session"}</button>
      </> : <button type="button" className="glass-primary" disabled={!places.length || busy}
        onClick={()=>{setError("");dialog.current?.showModal();}}><MessengerIcon name="plus"/>Start a room</button>}
    </footer>
    <dialog ref={dialog} className="room-sheet" aria-labelledby="room-sheet-title" onCancel={event=>{if (busy) event.preventDefault();}}>
      <form onSubmit={event=>{event.preventDefault();void submit();}}>
        <header><h2 id="room-sheet-title">New room</h2>
          <button className="glass-button" type="button" aria-label="Close room setup" disabled={busy} onClick={()=>dialog.current?.close()}><MessengerIcon name="close"/></button>
        </header>
        <div className="room-sheet-fields">
          <fieldset disabled={busy}><legend>Place</legend>
            <div className="room-place-picker" role="group" aria-label="Choose a place">{places.map(item=><button key={item.id} type="button" aria-pressed={place===item.id}
              onClick={()=>{attempt.current=undefined;setPlace(item.id);}}>
              <MessengerIcon name="location"/><span>{item.name}</span>
            </button>)}</div>
            {draftPlace?.description && <p className="presence-description">{draftPlace.description}</p>}
          </fieldset>
          <fieldset disabled={busy}><legend>Participants</legend>
            <div className="room-people">{characters.map(name=><button key={name} type="button" aria-pressed={participants.includes(name)}
              onClick={()=>{attempt.current=undefined;setParticipants(current=>current.includes(name) ? current.filter(item=>item!==name) : [...current,name]);}}>
              <ContactAvatar name={title(name)}/><span>{title(name)}</span>
            </button>)}</div>
          </fieldset>
          <label className="room-activity-label">Activity
            <input value={activity} maxLength={180} onChange={event=>{attempt.current=undefined;setActivity(event.target.value);}}
              disabled={busy} placeholder="What are you doing together?"/>
          </label>
        </div>
        <footer className="room-sheet-footer">
          {error && <p role="alert" className="glass-status">{error}</p>}
          <button className="glass-primary" type="submit" disabled={busy || !place || !participants.length || !activity.trim()}>
            {busy ? "Opening…" : "Open room"}
          </button>
        </footer>
      </form>
    </dialog>
  </main>;
}
