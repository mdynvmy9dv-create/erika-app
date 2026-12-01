"use client";
import {ScreenHeader} from "../messenger-ui";
import {PhotoViewer} from "../thread-ui";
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
  const [photo,setPhoto]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetchPage(null,controller.signal).then(page=>{
      setMessages(page.messages);
      setNext(page.next);
    }).catch(()=>{if(!controller.signal.aborted)setError("Couldn’t load conversation history.");})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[]);
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Conversation archive" back={{href:"/threads?chat=erika",label:"Back to chat"}}/>
    <div className="chat-scroll archive-list">
      {messages.length>0 && <ol className="ios-list">
        {messages.map(entry=><li key={entry.id} className="archive-entry">
          <div className="archive-meta">
            <strong>{entry.role==="user" ? "You" : "Erika"}</strong>
            <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString()}</time>
            {entry.source==="kindroid" && <span>Kindroid</span>}
          </div>
          {entry.text && <p className="whitespace-pre-wrap">{entry.text}</p>}
          {entry.image?.startsWith("/api/photos/") &&
            <button className="glass-button" type="button" onClick={()=>setPhoto(entry.image ?? "")}>Open photo</button>}
        </li>)}
      </ol>}
      {!loading && !error && !messages.length && <p className="glass-status">No saved conversations yet.</p>}
      {next && <button type="button" disabled={loading} className="glass-button" onClick={async()=>{
        setLoading(true);setError("");
        try{const page=await fetchPage(next);setMessages(current=>[...current,...page.messages]);setNext(page.next);}
        catch{setError("Couldn’t load older messages.");}
        finally{setLoading(false);}
      }}>Load older messages</button>}
      {(loading || error) && <p className="glass-status" role="status">{loading ? "Loading…" : error}</p>}
    </div>
    {photo && <PhotoViewer src={photo} close={()=>setPhoto("")}/>}
  </main>;
}
