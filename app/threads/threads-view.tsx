"use client";

import {isSameMessageGroup} from "@/lib/message-grouping";

import {useHoldAction} from "../use-hold-action";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import type {CharacterOutreach} from "@/lib/social-outreach";
import {socialReplyProgress} from "@/lib/social-reply-progress";
import type {SocialThread,SocialTurn} from "@/lib/social-threads";
import {ContactAvatar,GroupAvatar,PhotoViewer,TypingDots} from "../thread-ui";
import {MessengerIcon,MessengerTabs} from "../messenger-ui";
import type {RequestedPhoto} from "@/lib/requested-photos";
import type {InboxRow,InboxThread} from "@/lib/inbox";
import {clearChatSnapshots,readChatSnapshot,writeChatSnapshot} from "../session-chat-cache";
import {useConversationScroll} from "../use-conversation-scroll";
import {updateInbox} from "../inbox-client";
import {RequestedPhotoStatus,submitPhoto} from "../requested-photo-ui";
import {looksLikePhotoRequest} from "@/lib/photo-request-intent";
import {VoiceDraft} from "../voice-tools";

const labels = {bella:"Bella",mia:"Mia",group:"Erika, Bella & Mia"};
const threads:SocialThread[] = ["bella","mia","group"];
type ThreadData = {turns:SocialTurn[];outreach:CharacterOutreach[];inbox?:InboxRow;photos?:RequestedPhoto[];nextBefore?:string};
const dateLabel = (at:string) => new Date(at).toLocaleDateString([], {dateStyle:"medium"});
const clock = (at:string) => new Date(at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});

export default function Threads({thread,allowReplyRetry}:{thread?:SocialThread;allowReplyRetry:boolean}) {
  const [search,setSearch] = useState("");
  const [actions,setActions] = useState<string>();
  const [inbox,setInbox] = useState<InboxRow[]>(()=>readChatSnapshot<InboxRow[]>("inbox") ?? []);
  const read = useRef(-1);
  const inboxWrite = useRef(0);
  const swipe = useRef<{key:string;x:number;y:number}|null>(null);
  const [conversations,setConversations] = useState<Partial<Record<SocialThread,ThreadData>>>(()=>thread ? {[thread]:readChatSnapshot<ThreadData>("thread:"+thread)} : {});
  const photoAttempt=useRef<{request:string;id:string}|null>(null);
  const [photo,setPhoto] = useState("");
  const attemptKey=thread ? "pending-send:"+thread : "";
  const [draft,setDraft] = useState(()=>readChatSnapshot<{message:string}>(attemptKey)?.message ?? "");
  const [status,setStatus] = useState("");
  const hold=useHoldAction();
  const [sending,setSending] = useState(false);
  const [retrying,setRetrying] = useState<string>();
  const data = thread ? conversations[thread] : undefined;
  const scroll=useConversationScroll(thread ?? "",!!data);
  const [earlier,setEarlier]=useState<{turns:SocialTurn[];nextBefore?:string}>();
  const [loadingEarlier,setLoadingEarlier]=useState(false);
  const paging=useRef(false);
  const before=earlier ? earlier.nextBefore : data?.nextBefore;

  useEffect(()=>{
    const controller = new AbortController();
    let reading = false;
    const seenReplies=new Set<string>();
    let baseline=false;
    let previousPayload="";
    async function refresh() {
      if (document.visibilityState==="hidden" || reading) return;
      reading = true;
      const revision = inboxWrite.current;
      try {
        const response = await fetch(thread ? "/api/threads?thread="+thread : "/api/inbox",{
          signal:controller.signal,cache:"no-store",
        });
        if (!response.ok || controller.signal.aborted) {
          if (response.status===401) clearChatSnapshots();
          return;
        }
        const json=await response.text();
        if (json===previousPayload) return;
        previousPayload=json;
        if (thread) {
          const payload:ThreadData = JSON.parse(json);
          const serverAt=Number(response.headers.get("X-Erika-Observed-At") ?? NaN);
          for (const turn of payload.turns) {
            if (turn.status!=="done" || seenReplies.has(turn.id)) continue;
            seenReplies.add(turn.id);
            const committed=Date.parse(turn.reply_committed_at ?? "");
            if (baseline && Number.isFinite(serverAt) && Number.isFinite(committed)) {
              console.info("social_reply_delivery",{client_delivery_ms:Math.max(0,serverAt-committed)});
            }
          }
          baseline=true;
          writeChatSnapshot("thread:"+thread,payload);
          setConversations(current=>({...current,[thread]:payload}));
        } else {
          const {rows} = JSON.parse(json);
          if (revision===inboxWrite.current) {
            setInbox(rows);
            writeChatSnapshot("inbox",rows);
          }
        }
      } catch { /* Poll again on the next interval or when the app resumes. */ }
      finally {reading=false;}
    }
    const check = ()=>void refresh();
    check();
    const interval = setInterval(check,thread ? 2000 : 12000);
    window.addEventListener("focus",check);
    window.addEventListener("online",check);
    document.addEventListener("visibilitychange",check);
    return ()=>{controller.abort();clearInterval(interval);window.removeEventListener("focus",check);window.removeEventListener("online",check);document.removeEventListener("visibilitychange",check);};
  },[thread]);

  useEffect(()=>{
    const snapshot=data?.inbox;
    if (!thread || !snapshot || !scroll.atLatest || photo || document.visibilityState!=="visible" || read.current>=snapshot.received) return;
    read.current=snapshot.received;
    if (snapshot.read_through>=snapshot.received && !snapshot.forced_unread) return;
    void updateInbox(thread,{seen:snapshot.received,unread:false}).catch(()=>{read.current=-1;});
  },[thread,data,scroll.atLatest,photo]);

  async function loadEarlier() {
    if (!thread || !before || paging.current) return;
    paging.current=true;
    setLoadingEarlier(true);
    setStatus("");
    try {
      const response=await fetch("/api/threads?thread="+thread+"&before="+encodeURIComponent(before),{cache:"no-store"});
      if (!response.ok) throw Error();
      const page:Pick<ThreadData,"turns"|"nextBefore">=await response.json();
      scroll.preservePrepend();
      setEarlier(current=>({turns:[...page.turns,...(current?.turns ?? data?.turns ?? [])],nextBefore:page.nextBefore}));
    } catch {
      setStatus("Earlier messages couldn’t load.");
    } finally {
      paging.current=false;
      setLoadingEarlier(false);
    }
  }

  async function retryReply(turn:SocialTurn) {
    if (retrying) return;
    setRetrying(turn.id);
    setStatus("");
    try {
      const response=await fetch("/api/threads",{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:turn.id,thread:turn.thread,failure:turn.failure_code})});
      const row=await response.json();
      if (!response.ok) throw Error(row.error || "Couldn’t retry the reply.");
      const replace=(item:SocialTurn)=>item.id===turn.id ? row as SocialTurn : item;
      setConversations(current=>{
        const previous=current[turn.thread];
        return previous ? {...current,[turn.thread]:{...previous,turns:previous.turns.map(replace)}} : current;
      });
      setEarlier(current=>current && {...current,turns:current.turns.map(replace)});
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Couldn’t retry the reply.");
    } finally {
      setRetrying(undefined);
    }
  }

  async function send() {
    if (!thread || !draft.trim() || sending) return;
    if (thread!=="group" && looksLikePhotoRequest(draft)) {
      await queuePhoto(thread,draft.trim());
      return;
    }
    setSending(true);
    setStatus("");
    const message=draft.trim();
    const previousAttempt=readChatSnapshot<{id:string;message:string}>(attemptKey);
    const body={id:previousAttempt?.message===message ? previousAttempt.id : crypto.randomUUID(),thread,message};
    writeChatSnapshot(attemptKey,body);
    try {
      const response = await fetch("/api/threads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const row = await response.json();
      if (!response.ok) {
        if (response.status<500 && response.status!==408 && response.status!==429) writeChatSnapshot(attemptKey,undefined);
        throw Error(row.error || "Unable to send.");
      }
      writeChatSnapshot(attemptKey,undefined);
      scroll.scrollToLatest();
      setConversations(current=>{
        const previous = current[thread];
        return {...current,[thread]:{...previous,outreach:previous?.outreach ?? [],turns:[...(previous?.turns ?? []).filter(turn=>turn.id!==row.id),row]}};
      });
      setDraft(current=>current.trim()===message ? "" : current);
    } catch(error) {setStatus(error instanceof Error ? error.message : "Unable to send.");}
    finally {setSending(false);}
  }

  async function queuePhoto(thread:"bella"|"mia",request:string) {
    const attempt=photoAttempt.current?.request===request ? photoAttempt.current : {request,id:crypto.randomUUID()};
    photoAttempt.current=attempt;
    setSending(true);
    setStatus("");
    try {
      const row=await submitPhoto(attempt.id,thread,request);
      if (!row) return;
      scroll.scrollToLatest();
      setConversations(current=>{
        const previous=current[thread];
        return {...current,[thread]:{...previous,turns:previous?.turns??[],outreach:previous?.outreach??[],
          photos:[row,...(previous?.photos??[]).filter(item=>item.id!==row.id)]}};
      });
      photoAttempt.current=null;
      setDraft("");
    } catch (error) {setStatus(error instanceof Error ? error.message : "Photo request unavailable.");}
    finally {setSending(false);}
  }

  async function savePreference(key:InboxThread, changes:Parameters<typeof updateInbox>[1]) {
    inboxWrite.current++;
    try {
      await updateInbox(key,changes);
      const response=await fetch("/api/inbox",{cache:"no-store"});
      if (response.ok) setInbox((await response.json()).rows);
      setStatus("");
    } catch {setStatus("Could not save conversation preference.");}
    finally {inboxWrite.current++;}
  }

  if (!thread) {
    const query = search.trim().toLocaleLowerCase();
    const items = (["erika",...threads] as const).map(key=>{
      const row=inbox.find(item=>item.thread===key);
      return {key,row,label:key==="erika" ? "Erika" : labels[key],text:row?.preview ?? "Start a conversation",at:row?.preview_at};
    }).filter(item=>!query || (item.label+" "+item.text).toLocaleLowerCase().includes(query))
      .sort((a,b)=>Number(!!b.row?.pinned)-Number(!!a.row?.pinned) || (b.at ?? "").localeCompare(a.at ?? ""));
    return <main className="chat-shell user-surface">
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
      <nav className="chat-scroll thread-directory" aria-label="Conversations">
        {!items.length && <p className="py-6 text-sm text-[var(--hint)]">No chats match your search.</p>}
        {items.map(item=>{
          const unreadCount = item.row ? Math.max(item.row.received-item.row.read_through,item.row.forced_unread ? 1 : 0) : 0;
          const target = "/threads?chat="+item.key;
          return <div key={item.key} {...hold(()=>setActions(item.key))} onTouchStart={event=>{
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
              <Link href={target} className="flex min-w-0 flex-1 items-center gap-3 py-2">
                {item.key==="group" ? <GroupAvatar/> : <ContactAvatar name={item.label}/>}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={"truncate text-[17px] "+(unreadCount ? "font-bold" : "font-semibold")}>{item.label}</span>
                    {item.at && <time className="shrink-0 text-[12px] text-[var(--hint)]" dateTime={item.at}>{clock(item.at)}</time>}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <small className="line-clamp-2 text-[15px] leading-tight">{item.text}</small>
                    {unreadCount>0 && <span className="unread-count" aria-label={unreadCount+" unread"}>{unreadCount}</span>}
                  </span>
                </span>
              </Link>
              <button type="button" aria-label={item.label+" chat options"} aria-expanded={actions===item.key} className="icon-control"
                onClick={()=>setActions(actions===item.key ? undefined : item.key)}><MessengerIcon name="more"/></button>
            </div>
            {actions===item.key && <div className="conversation-actions">
              <button className="min-h-9 px-2" onClick={()=>void savePreference(item.key,{pinned:!item.row?.pinned})}>{item.row?.pinned ? "Unpin" : "Pin"}</button>
              <button className="min-h-9 px-2" onClick={()=>void savePreference(item.key,{muted:!item.row?.muted})}>{item.row?.muted ? "Unmute" : "Mute"}</button>
              <button className="min-h-9 px-2" onClick={()=>void savePreference(item.key,unreadCount ?
                {seen:item.row?.received,unread:false} : {unread:true})}>{unreadCount ? "Mark as read" : "Mark as unread"}</button>
            </div>}
          </div>;
        })}
      </nav>
      {!scroll.atLatest && <button type="button" className="chat-jump" onClick={scroll.scrollToLatest}>Latest messages</button>}
    {status && <p role="status" className="px-4 py-1 text-sm">{status}</p>}
      <MessengerTabs active="Chats"/>
    </main>;
  }

  const timelineNow=Date.now();
  const pending = [...(data?.turns ?? [])].reverse().find(row=>socialReplyProgress(row,timelineNow)==="typing");
  const visibleTurns = [...new Map([...(earlier?.turns ?? []),...(data?.turns ?? [])].map(turn=>[turn.id,turn])).values()];
  const messages = [
    ...visibleTurns.map(turn=>({at:turn.created_at,turn,note:null,job:null,delivery:false})),
    ...(data?.outreach.map(note=>({at:note.created_at,note,turn:null,job:null,delivery:false})) ?? []),
    ...(data?.photos?.flatMap(job=>[
      ...(job.origin!=="spontaneous" ? [{at:job.created_at,turn:null,note:null,job,delivery:false}] : []),
      ...(job.delivered_at ? [{at:job.delivered_at,turn:null,note:null,job,delivery:true}] : []),
    ]) ?? []),
  ].sort((a,b)=>a.at.localeCompare(b.at));
  const profile = thread==="group" ? "/contacts?group=1" : "/contacts?person="+thread;
  return <main className="chat-shell user-surface">
    <header className="screen-header">
      <Link className="icon-control" href="/threads" aria-label="Back to chats"><MessengerIcon name="back"/></Link>
      <Link className="flex min-w-0 flex-1 items-center gap-2" href={profile}>
        {thread==="group" ? <GroupAvatar/> : <ContactAvatar name={labels[thread]}/>}
        <h1 className="truncate">{labels[thread]}</h1>
      </Link>
    </header>
    <section ref={scroll.list} onScroll={scroll.onScroll} className="chat-scroll" aria-label={labels[thread]} aria-live="polite">
      <div ref={scroll.content} className="space-y-2">
      {before && <button type="button" disabled={loadingEarlier} className="mx-auto block rounded-full px-3 py-2 text-sm text-[var(--accent)]"
        onClick={()=>void loadEarlier()}>{loadingEarlier ? "Loading…" : "Earlier messages"}</button>}
      {messages.map(({at,turn,note,job,delivery},index)=>{
        const prior=messages[index-1];
        const following=messages[index+1];
        const continuesOwner=turn && !turn.reply && turn.status!=="failed" &&
          following?.turn && !following.turn.initiated_by_character && isSameMessageGroup(at,following.at);
        const continuesSpeaker=turn?.reply && following?.turn?.initiated_by_character &&
          following.turn.speaker===turn.speaker && !!following.turn.reply && isSameMessageGroup(at,following.at);
        const grouped=!!turn?.initiated_by_character && !!turn.reply && !!prior?.turn?.initiated_by_character &&
          !!prior.turn.reply && prior.turn.speaker===turn.speaker && isSameMessageGroup(prior.at,at);
        return <div data-grouped={grouped} key={note ? note.character_id+note.day : turn?.id ?? job?.id+(delivery ? ":photo" : ":request")}>
        {(index===0 || dateLabel(messages[index-1].at)!==dateLabel(at)) && <p className="message-day">{dateLabel(at)}</p>}
        {job && !delivery && <article>
          <p className="chat-bubble chat-outgoing">{job.request_text}</p>
          <RequestedPhotoStatus job={job}/>
        </article>}
        {job?.image_path && delivery && <button type="button" aria-label={"Open photo from "+labels[thread]} className="block overflow-hidden rounded-2xl"
          onClick={()=>setPhoto(job.image_path ?? "")}><img src={job.image_path+"?thumb=1"} decoding="async" loading="lazy" alt={"Photo from "+labels[thread]} className="chat-photo-thumb"/></button>}
        {note && <article><p className="chat-bubble chat-incoming">{note.message}</p></article>}
        {turn && <article className="space-y-1">
          {!turn.initiated_by_character && <div><p className="chat-bubble chat-outgoing">{turn.message}</p>{!continuesOwner && <time className="message-time text-right" dateTime={at}>{clock(at)}</time>}</div>}
          {turn.reply && <>{thread==="group" && !grouped && <div className="flex items-center gap-2 px-1 text-xs font-semibold text-[var(--hint)]"><span className="group-speaker"><ContactAvatar name={turn.speaker}/></span>{turn.speaker}</div>}
            <p className="chat-bubble chat-incoming">{turn.reply}</p>
            {!continuesSpeaker && turn.reply_committed_at && <time className="message-time" dateTime={turn.reply_committed_at}>{clock(turn.reply_committed_at)}</time>}</>}
          {turn.status==="failed" && <div className="flex justify-end gap-2 text-xs text-[var(--hint)]">
            <span>{turn.failure_code==="budget_or_duplicate" ? "Text allowance unavailable. Your message is saved." : "Your message is saved. The reply couldn’t load."}</span>
            {allowReplyRetry && !turn.initiated_by_character && ["budget_or_duplicate","reply_failed"].includes(turn.failure_code ?? "") &&
              <button type="button" className="text-[var(--accent)]" disabled={!!retrying} onClick={()=>void retryReply(turn)}>Retry reply</button>}
          </div>}
        </article>}
      </div>;})}
      {pending && <TypingDots name={pending.speaker}/>}
      </div>
    </section>
    {status && <p role="status" className="px-4 py-1 text-sm">{status}</p>}
    {photo && <PhotoViewer src={photo} close={()=>setPhoto("")}/>}
    <form className="chat-composer" onSubmit={event=>{event.preventDefault();void send();}}>
      <input aria-label="Message" placeholder="Message" className="min-w-0 flex-1 rounded-full border border-neutral-500/40 px-4 py-2" value={draft}
        maxLength={1600} onChange={event=>setDraft(event.target.value)} />
      <VoiceDraft compact onTranscript={text=>setDraft(current=>current ? current+" "+text : text)}/>
      <button aria-label="Send" className="size-9 shrink-0 rounded-full bg-blue-600 text-xl text-white disabled:opacity-40" disabled={sending || !draft.trim()}>↑</button>
    </form>
  </main>;
}
