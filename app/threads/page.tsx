"use client";

import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import type {CharacterOutreach} from "@/lib/social-outreach";
import type {SocialThread,SocialTurn} from "@/lib/social-threads";
import {ContactAvatar,TypingDots} from "../thread-ui";
import {VoiceDraft} from "../voice-tools";

const labels = {bella:"Bella",mia:"Mia",group:"Erika, Bella & Mia"};
const threads:SocialThread[] = ["bella","mia","group"];
type ThreadData = {turns:SocialTurn[];outreach:CharacterOutreach[]};
type Preview = {text:string;at?:string;incoming?:boolean};
const clock = (at:string) => new Date(at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});

function preview(data?:ThreadData):Preview {
  const newest = data?.turns.at(-1);
  const outreach = data?.outreach[0];
  if (outreach && (!newest || outreach.created_at > newest.created_at)) {
    return {text:outreach.message,at:outreach.created_at,incoming:true};
  }
  return newest ? {text:newest.reply ?? newest.message,at:newest.created_at,incoming:!!newest.reply} : {text:"Start a conversation"};
}

export default function Threads() {
  const [thread,setThread] = useState<SocialThread>();
  const [conversations,setConversations] = useState<Partial<Record<SocialThread,ThreadData>>>({});
  const [erika,setErika] = useState<Preview>({text:"Open conversation"});
  const [seen,setSeen] = useState<Record<string,string>>({});
  const [draft,setDraft] = useState("");
  const [status,setStatus] = useState("");
  const [sending,setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const data = thread ? conversations[thread] : undefined;
  const latest = preview(data);
  const lastStatus = data?.turns.at(-1)?.status;

  useEffect(()=>{
    try {setSeen(JSON.parse(localStorage.getItem("conversation-seen") ?? "{}"));} catch {}
  },[]);
  useEffect(()=>{
    const controller = new AbortController();
    async function refresh() {
      const selected = thread ? [thread] : threads;
      await Promise.all(selected.map(async key=>{
        const response = await fetch("/api/threads?thread="+key,{signal:controller.signal,cache:"no-store"});
        if (response.ok && !controller.signal.aborted) {
          const payload:ThreadData = await response.json();
          setConversations(current=>({...current,[key]:payload}));
        }
      }));
      if (thread) return;
      const response = await fetch("/api/messages?preview=1",{signal:controller.signal,cache:"no-store"});
      if (response.ok) {
        const payload = await response.json();
        const newest = payload.messages.at(-1);
        if (newest) setErika({text:newest.type==="image" ? "Photo" : newest.text,at:newest.created_at,incoming:newest.role==="assistant"});
      }
    }
    const check = ()=>void refresh().catch(()=>undefined);
    check();
    const interval = setInterval(check,thread ? 2500 : 15000);
    return ()=>{controller.abort();clearInterval(interval);};
  },[thread]);
  useEffect(()=>{
    if (!thread || !latest.at) return;
    const at = latest.at;
    setSeen(current=>{
      if (current[thread]===at) return current;
      const next = {...current,[thread]:at};
      localStorage.setItem("conversation-seen",JSON.stringify(next));
      return next;
    });
    end.current?.scrollIntoView({block:"end"});
  },[thread,latest.at,lastStatus]);

  async function send() {
    if (!thread || !draft.trim() || sending) return;
    setSending(true);
    setStatus("");
    const body = {id:crypto.randomUUID(),thread,message:draft.trim()};
    try {
      const response = await fetch("/api/threads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const row = await response.json();
      if (!response.ok) {
        if (row.error?.startsWith("The message was saved.")) setDraft("");
        throw Error(row.error);
      }
      setConversations(current=>{
        const previous = current[thread];
        return {...current,[thread]:{outreach:previous?.outreach ?? [],turns:[...(previous?.turns ?? []).filter(turn=>turn.id!==row.id),row]}};
      });
      setDraft("");
    } catch(error) {setStatus(error instanceof Error ? error.message : "Unable to send.");}
    finally {setSending(false);}
  }

  if (!thread) return <main className="chat-shell">
    <header className="chat-header flex items-end justify-between">
      <h1 className="text-2xl font-bold">Messages</h1>
      <Link href="/admin" className="text-sm text-blue-600 dark:text-blue-400">Dashboard</Link>
    </header>
    <nav className="chat-scroll px-4" aria-label="Conversations">
      {[{key:"erika" as const,label:"Erika",...erika},...threads.map(key=>({key,label:labels[key],...preview(conversations[key])}))]
        .sort((a,b)=>(b.at ?? "").localeCompare(a.at ?? "")).map(item=>{
          const unread = item.key!=="erika" && item.incoming && item.at !== seen[item.key];
          const content = <><ContactAvatar key={item.label} name={item.key==="group" ? "Group" : item.label}/>
            <span className="min-w-0 flex-1 border-b border-neutral-500/20 py-3">
              <span className="flex items-center justify-between gap-2">
                <strong className="truncate">{item.label}</strong>
                {item.at && <time className="shrink-0 text-xs opacity-60">{clock(item.at)}</time>}
              </span>
              <span className="block truncate text-sm opacity-70">{item.text}</span>
            </span>
            {unread && <span className="size-2 shrink-0 rounded-full bg-blue-600" aria-label="Unread"/>}
          </>;
          const rowClass="flex w-full min-h-16 items-center gap-3 text-left";
          const key=item.key;
          return key==="erika" ? <Link key={key} className={rowClass} href="/">{content}</Link>
            : <button key={key} className={rowClass} onClick={()=>{setThread(key);setStatus("");}}>{content}</button>;
        })}
    </nav>
  </main>;

  const pending = [...(data?.turns ?? [])].reverse().find(row=>row.status==="pending");
  return <main className="chat-shell">
    <header className="chat-header grid grid-cols-[1fr_auto_1fr] items-center">
      <button className="justify-self-start text-blue-600 dark:text-blue-400" disabled={sending} onClick={()=>{setThread(undefined);setDraft("");}}>‹ Messages</button>
      <div className="flex flex-col items-center gap-1"><ContactAvatar key={thread} name={thread==="group" ? "Group" : labels[thread]}/><h1 className="text-xs font-semibold">{labels[thread]}</h1></div>
    </header>
    <section className="chat-scroll space-y-2" aria-label={labels[thread]} aria-live="polite">
      {[
        ...(data?.turns.map(turn=>({at:turn.created_at,turn,note:null})) ?? []),
        ...(data?.outreach.map(note=>({at:note.created_at,note,turn:null})) ?? []),
      ].sort((a,b)=>a.at.localeCompare(b.at)).map(({at,turn,note})=>note ?
        <article key={note.character_id+note.day}><p className="chat-bubble chat-incoming">{note.message}</p></article>
        : turn && <article key={turn.id} className="space-y-1">
          {!turn.initiated_by_character && <p className="chat-bubble chat-outgoing" title={clock(at)}>{turn.message}</p>}
          {turn.reply && <>{thread==="group" && <p className="px-2 text-xs opacity-60">{turn.speaker}</p>}
            <p className="chat-bubble chat-incoming">{turn.reply}</p></>}
          {turn.status==="failed" && <p className="text-right text-xs opacity-60">Reply unavailable</p>}
        </article>)}
      {pending && <TypingDots name={pending.speaker}/>}
      <div ref={end}/>
    </section>
    {status && <p role="status" className="px-4 py-1 text-sm">{status}</p>}
    <form className="chat-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      <input aria-label="Message" placeholder="Message" className="min-w-0 flex-1 rounded-full border border-neutral-500/40 px-4 py-2" value={draft}
        maxLength={1600} onChange={event=>setDraft(event.target.value)} />
      <VoiceDraft compact onTranscript={text=>setDraft(current=>current ? current+" "+text : text)}/>
      <button aria-label="Send" className="size-9 shrink-0 rounded-full bg-blue-600 text-xl text-white disabled:opacity-40" disabled={sending || !draft.trim()}>↑</button>
    </form>
  </main>;
}
