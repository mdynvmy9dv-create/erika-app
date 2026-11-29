"use client";

import {useEffect,useState} from "react";
import Link from "next/link";
import type {CharacterOutreach} from "@/lib/social-outreach";
import type {SocialThread,SocialTurn} from "@/lib/social-threads";

const labels = {bella:"Bella",mia:"Mia",group:"Erika, Bella & Mia"};
export default function Threads() {
  const [thread,setThread] = useState<SocialThread>("bella");
  const [loaded,setLoaded] = useState<{thread:SocialThread; turns:SocialTurn[]}>();
  const [outreach,setOutreach] = useState<{thread:SocialThread; items:CharacterOutreach[]}>();
  const [draft,setDraft] = useState("");
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch("/api/threads?thread="+thread,{signal:controller.signal,cache:"no-store"});
        if (!response.ok) throw Error();
        const {turns,outreach} = await response.json();
        if (!controller.signal.aborted) {setLoaded({thread,turns});setOutreach({thread,items:outreach});}
      } catch {
        if (!controller.signal.aborted) setStatus("Conversation unavailable.");
      }
    };
    void refresh();
    const interval = setInterval(()=>void refresh(),10000);
    return ()=>{controller.abort();clearInterval(interval);};
  },[thread]);
  async function send() {
    if (!draft.trim() || busy) return;
    setBusy(true);
    setStatus("Sending…");
    const body = {id:crypto.randomUUID(),thread,message:draft.trim()};
    try {
      const response = await fetch("/api/threads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if (!response.ok) {
        const payload = await response.json();
        if (payload.error?.startsWith("The message was saved.")) setDraft("");
        throw Error(payload.error);
      }
      const row:SocialTurn = await response.json();
      setLoaded(current=>({thread,turns:[...(current?.thread===thread ? current.turns.filter(turn=>turn.id!==row.id) : []),row]}));
      setDraft("");
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to send.");
    } finally {setBusy(false);}
  }
  return <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-4 px-4 py-6">
    <header className="flex items-center justify-between">
      <Link className="text-blue-500" href="/">‹ Erika</Link>
      <h1 className="text-lg font-semibold">Conversations</h1>
      <span aria-hidden="true" className="w-12" />
    </header>
    <nav aria-label="Conversations" className="flex flex-wrap gap-2">
      {(Object.keys(labels) as SocialThread[]).map(key=><button key={key} aria-pressed={thread===key}
        className={"rounded-full px-4 py-2 "+(thread===key ? "bg-blue-600 text-white" : "bg-neutral-200 text-black dark:bg-neutral-800 dark:text-white")}
        disabled={busy} onClick={()=>{setThread(key);setStatus("");setDraft("");}}>{labels[key]}</button>)}
    </nav>
    <section aria-label={labels[thread]} className="flex flex-1 flex-col gap-3" aria-live="polite">
      {[
        ...(loaded?.thread===thread ? loaded.turns.map(turn=>({at:turn.created_at,turn,note:null})) : []),
        ...(outreach?.thread===thread ? outreach.items.map(note=>({at:note.created_at,note,turn:null})) : []),
      ].sort((a,b)=>a.at.localeCompare(b.at)).map(({turn:row,note})=>note ?
        <article key={note.character_id+note.day}>
          <p className="px-2 text-xs capitalize text-neutral-500">{note.character_id}</p>
          <p className="w-fit rounded-2xl bg-neutral-200 px-4 py-2 text-black dark:bg-neutral-800 dark:text-white">{note.message}</p>
        </article> : row && <article key={row.id} className="flex flex-col gap-1">
          {!row.initiated_by_character && <p className="self-end whitespace-pre-wrap break-words rounded-2xl bg-blue-600 px-4 py-2 text-white [max-width:85%]">{row.message}</p>}
          {row.reply && <>
            <p className="px-2 text-xs text-neutral-500">{row.speaker}</p>
            <p className="self-start whitespace-pre-wrap break-words rounded-2xl bg-neutral-200 px-4 py-2 text-black dark:bg-neutral-800 dark:text-white [max-width:85%]">{row.reply}</p>
          </>}
          {row.status==="failed" && <p className="self-end text-xs text-neutral-500">Reply unavailable</p>}
        </article>)}
    </section>
    {status && <p role="status" className="text-sm">{status}</p>}
    <form className="flex gap-2" onSubmit={event=>{event.preventDefault();void send();}}>
      <input aria-label="Message" placeholder="Message" className="min-w-0 flex-1 rounded-full border px-4 py-2" value={draft}
        maxLength={1600} onChange={event=>setDraft(event.target.value)} />
      <button className="rounded-full bg-blue-600 px-4 text-white disabled:opacity-50" disabled={busy || !draft.trim()}>Send</button>
    </form>
  </main>;
}
