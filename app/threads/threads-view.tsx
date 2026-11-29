"use client";

import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import type {CharacterOutreach} from "@/lib/social-outreach";
import type {SocialThread,SocialTurn} from "@/lib/social-threads";
import {ContactAvatar,GroupAvatar,TypingDots} from "../thread-ui";
import {MessengerIcon,MessengerTabs} from "../messenger-ui";
import {VoiceDraft} from "../voice-tools";

const labels = {bella:"Bella",mia:"Mia",group:"Erika, Bella & Mia"};
const threads:SocialThread[] = ["bella","mia","group"];
type ThreadData = {turns:SocialTurn[];outreach:CharacterOutreach[]};
type Preview = {text:string;at?:string;incoming?:boolean};
const dateLabel = (at:string) => new Date(at).toLocaleDateString([], {dateStyle:"medium"});
const clock = (at:string) => new Date(at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});

function preview(data?:ThreadData):Preview {
  const newest = data?.turns.at(-1);
  const outreach = data?.outreach[0];
  if (outreach && (!newest || outreach.created_at > newest.created_at)) {
    return {text:outreach.message,at:outreach.created_at,incoming:true};
  }
  return newest ? {text:newest.reply ?? newest.message,at:newest.created_at,incoming:!!newest.reply} : {text:"Start a conversation"};
}

export default function Threads({thread}:{thread?:SocialThread}) {
  const [search,setSearch] = useState("");
  const [actions,setActions] = useState<string>();
  const [options,setOptions] = useState<Record<string,{pinned?:boolean;unread?:boolean}>>({});
  const swipe = useRef<{key:string;x:number;y:number}|null>(null);
  const [conversations,setConversations] = useState<Partial<Record<SocialThread,ThreadData>>>({});
  const [erika,setErika] = useState<Preview>({text:"Open conversation"});
  const [seen,setSeen] = useState<Record<string,string>>({});
  const [seenReplies,setSeenReplies] = useState<Record<string,string[]>>({});
  const [draft,setDraft] = useState("");
  const [status,setStatus] = useState("");
  const [sending,setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const data = thread ? conversations[thread] : undefined;
  const latest = preview(data);
  const lastStatus = data?.turns.at(-1)?.status;

  useEffect(()=>{
    try {
      setSeen(JSON.parse(localStorage.getItem("conversation-seen") ?? "{}"));
      setSeenReplies(JSON.parse(localStorage.getItem("conversation-replies-seen") ?? "{}"));
      setOptions(JSON.parse(localStorage.getItem("conversation-options") ?? "{}"));
    } catch {}
  },[]);
  useEffect(()=>{
    const controller = new AbortController();
    async function refresh() {
      if (document.visibilityState==="hidden") return;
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
    const interval = setInterval(check,thread ? 2000 : 4000);
    window.addEventListener("focus",check);
    document.addEventListener("visibilitychange",check);
    return ()=>{controller.abort();clearInterval(interval);window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check);};
  },[thread]);
  useEffect(()=>{
    if (!thread || !latest.at || !data) return;
    const replied = data.turns.filter(turn=>turn.status==="done").map(turn=>turn.id);
    setSeenReplies(current=>{
      const ids = [...new Set([...(current[thread] ?? []),...replied])].slice(-60);
      if (JSON.stringify(ids)===JSON.stringify(current[thread])) return current;
      const next = {...current,[thread]:ids};
      try {localStorage.setItem("conversation-replies-seen",JSON.stringify(next));} catch {}
      return next;
    });
    const at = latest.at;
    setSeen(current=>{
      if (current[thread]===at) return current;
      const next = {...current,[thread]:at};
      localStorage.setItem("conversation-seen",JSON.stringify(next));
      return next;
    });
  },[thread,data,latest.at]);
  useEffect(()=>{
    const scroll = end.current?.parentElement;
    if (scroll && scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<160) {
      end.current?.scrollIntoView({block:"end"});
    }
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

  function toggleOption(key:string, option:"pinned"|"unread") {
    setOptions(current=>{
      const next = {...current,[key]:{...current[key],[option]:!current[key]?.[option]}};
      try {localStorage.setItem("conversation-options",JSON.stringify(next));} catch {}
      return next;
    });
  }

  if (!thread) {
    const query = search.trim().toLocaleLowerCase();
    const items = [{key:"erika" as const,label:"Erika",...erika},...threads.map(key=>({key,label:labels[key],...preview(conversations[key])}))]
      .filter(item=>!query || (item.label+" "+item.text).toLocaleLowerCase().includes(query))
      .sort((a,b)=>Number(!!options[b.key]?.pinned)-Number(!!options[a.key]?.pinned) || (b.at ?? "").localeCompare(a.at ?? ""));
    return <main className="chat-shell">
      <header className="directory-header">
        <div className="flex items-center justify-between">
          <Link className="icon-control" href="/settings" aria-label="Profile and settings"><ContactAvatar name="Alex"/></Link>
          <Link className="icon-control" href="/contacts" aria-label="New conversation"><MessengerIcon name="compose"/></Link>
        </div>
        <h1 className="directory-heading">Chats</h1>
        <label className="directory-search"><MessengerIcon name="search"/>
          <input type="search" aria-label="Search conversations" placeholder="Search chats" value={search} onChange={event=>setSearch(event.target.value)}/>
        </label>
      </header>
      <nav className="chat-scroll !px-4 !py-1" aria-label="Conversations">
        {!items.length && <p className="py-6 text-sm text-[var(--hint)]">No chats match your search.</p>}
        {items.map(item=>{
          const incoming = item.key==="erika" ? Number(item.incoming && !!item.at && (!seen.erika || item.at>seen.erika))
            : (conversations[item.key]?.turns.filter(turn=>turn.reply && !(seenReplies[item.key]?.includes(turn.id) ?? false)).length ?? 0)
            +(conversations[item.key]?.outreach.filter(note=>!seen[item.key] || note.created_at>seen[item.key]).length ?? 0);
          const unreadCount = Math.max(incoming,options[item.key]?.unread ? 1 : 0);
          const target = item.key==="erika" ? "/" : "/threads?chat="+item.key;
          return <div key={item.key} onTouchStart={event=>{
            const touch=event.touches[0]; swipe.current={key:item.key,x:touch.clientX,y:touch.clientY};
          }} onTouchEnd={event=>{
            const start=swipe.current;
            const touch=event.changedTouches[0];
            swipe.current=null;
            if(start?.key===item.key && Math.abs(touch.clientX-start.x)>60 && Math.abs(touch.clientY-start.y)<30) {
              setActions(actions===item.key ? undefined : item.key);
            }
          }}>
            <div className="conversation-row">
              <Link href={target} className="flex min-w-0 flex-1 items-center gap-3 py-2" onClick={()=>{
                if(options[item.key]?.unread) toggleOption(item.key,"unread");
              }}>
                {item.key==="group" ? <GroupAvatar/> : <ContactAvatar name={item.label}/>}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={"truncate text-[15px] "+(unreadCount ? "font-bold" : "font-semibold")}>{item.label}</span>
                    {item.at && <time className="shrink-0 text-[11px] text-[var(--hint)]" dateTime={item.at}>{clock(item.at)}</time>}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <small className="line-clamp-2 text-[13px] leading-tight">{item.text}</small>
                    {unreadCount>0 && <span className="unread-count" aria-label={unreadCount+" unread"}>{unreadCount}</span>}
                  </span>
                </span>
              </Link>
              <button type="button" aria-label={item.label+" chat options"} aria-expanded={actions===item.key} className="icon-control"
                onClick={()=>setActions(actions===item.key ? undefined : item.key)}><MessengerIcon name="more"/></button>
            </div>
            {actions===item.key && <div className="flex flex-wrap gap-2 rounded-lg bg-[var(--panel)] p-2 text-sm text-[var(--accent)]">
              <button className="min-h-9 px-2" onClick={()=>toggleOption(item.key,"pinned")}>{options[item.key]?.pinned ? "Unpin" : "Pin"}</button>
              <button className="min-h-9 px-2" onClick={()=>{
                if (unreadCount && item.key!=="erika") {
                  const ids = conversations[item.key]?.turns.filter(turn=>turn.reply).map(turn=>turn.id) ?? [];
                  const next = {...seenReplies,[item.key]:ids};
                  setSeenReplies(next);
                  try {localStorage.setItem("conversation-replies-seen",JSON.stringify(next));} catch {}
                }
                if (unreadCount && item.at) {
                  const next = {...seen,[item.key]:item.at};setSeen(next);
                  try {localStorage.setItem("conversation-seen",JSON.stringify(next));} catch {}
                }
                if (!unreadCount || options[item.key]?.unread) toggleOption(item.key,"unread");
              }}>{unreadCount ? "Mark as read" : "Mark as unread"}</button>
            </div>}
          </div>;
        })}
      </nav>
      <MessengerTabs active="Chats"/>
    </main>;
  }

  const pending = [...(data?.turns ?? [])].reverse().find(row=>row.status==="pending" && Date.now()-Date.parse(row.created_at)<65000);
  const messages = [
    ...(data?.turns.map(turn=>({at:turn.created_at,turn,note:null})) ?? []),
    ...(data?.outreach.map(note=>({at:note.created_at,note,turn:null})) ?? []),
  ].sort((a,b)=>a.at.localeCompare(b.at));
  const profile = thread==="group" ? "/contacts?group=1" : "/contacts?person="+thread;
  return <main className="chat-shell">
    <header className="screen-header">
      <Link className="icon-control" href="/threads" aria-label="Back to chats"><MessengerIcon name="back"/></Link>
      <Link className="flex min-w-0 flex-1 items-center gap-2" href={profile}>
        {thread==="group" ? <GroupAvatar/> : <ContactAvatar name={labels[thread]}/>}
        <h1 className="truncate">{labels[thread]}</h1>
      </Link>
    </header>
    <section className="chat-scroll space-y-2" aria-label={labels[thread]} aria-live="polite">
      {messages.map(({at,turn,note},index)=><div key={note ? note.character_id+note.day : turn?.id}>
        {(index===0 || dateLabel(messages[index-1].at)!==dateLabel(at)) && <p className="message-day">{dateLabel(at)}</p>}
        {note && <article><p className="chat-bubble chat-incoming">{note.message}</p></article>}
        {turn && <article className="space-y-1">
          {!turn.initiated_by_character && <div><p className="chat-bubble chat-outgoing">{turn.message}</p><time className="block text-right text-[10px] text-[var(--hint)]" dateTime={at}>{clock(at)}</time></div>}
          {turn.reply && <>{thread==="group" && <div className="flex items-center gap-2 px-1 text-xs font-semibold text-[var(--hint)]"><span className="group-speaker"><ContactAvatar name={turn.speaker}/></span>{turn.speaker}</div>}
            <p className="chat-bubble chat-incoming">{turn.reply}</p></>}
          {turn.status==="failed" && <p className="text-right text-xs text-[var(--hint)]">Reply unavailable</p>}
        </article>}
      </div>)}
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
