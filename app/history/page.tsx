"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

type Cursor = {before:string;id:string};
type Entry = {
  id:string|number; created_at:string; role:string; text:string|null; image:string|null; source:string|null;
};
async function fetchPage(cursor:Cursor|null,signal?:AbortSignal) {
  const query=new URLSearchParams(cursor ?? {});
  const response=await fetch("/api/history?"+query,{cache:"no-store",signal});
  if(!response.ok)throw Error("Couldn’t load conversation history.");
  return response.json() as Promise<{messages:Entry[];next:Cursor|null}>;
}

export default function History() {
  const [messages,setMessages]=useState<Entry[]>([]);
  const [next,setNext]=useState<Cursor|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetchPage(null,controller.signal).then(page=>{
      setMessages(page.messages);
      setNext(page.next);
    }).catch(()=>{if(!controller.signal.aborted)setError("Couldn’t load conversation history.");})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[]);
  return <main className="min-h-[100dvh] bg-black p-5 text-white">
    <div className="mx-auto max-w-2xl">
      <Link className="text-sm text-neutral-300" href="/threads?chat=erika">Back to chat</Link>
      <h1 className="my-4 text-3xl font-semibold">Conversation archive</h1>
      <ol className="divide-y divide-neutral-800">
        {messages.map(entry=><li key={entry.id} className="py-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <strong>{entry.role==="user"?"You":"Erika"}</strong>
            <time className="text-xs text-neutral-400" dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString()}</time>
            {entry.source==="kindroid" && <span className="text-xs text-neutral-400">Kindroid</span>}
          </div>
          {entry.text && <p className="whitespace-pre-wrap break-words">{entry.text}</p>}
          {entry.image?.startsWith("/api/photos/") && <a className="text-sm underline" href={entry.image}>Open photo</a>}
        </li>)}
      </ol>
      {!loading && !error && !messages.length && <p>No saved conversations yet.</p>}
      {next && <button disabled={loading} className="my-3 rounded bg-neutral-800 px-4 py-2" onClick={async()=>{
        setLoading(true);setError("");
        try{const page=await fetchPage(next);setMessages(current=>[...current,...page.messages]);setNext(page.next);}
        catch{setError("Couldn’t load older messages.");}
        finally{setLoading(false);}
      }}>Load older messages</button>}
      <p role="status">{loading?"Loading…":error}</p>
    </div>
  </main>;
}
