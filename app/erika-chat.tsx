"use client";

import {isSameMessageGroup} from "@/lib/message-grouping";

import { useEffect, useRef, useState } from "react";
import { ListenToReply, VoiceDraft } from "./voice-tools";
import {ContactAvatar,PhotoViewer,TypingDots} from "./thread-ui";
import Link from "next/link";
import {RequestedPhotoStatus,submitPhoto} from "./requested-photo-ui";
import {displayableChatText} from "@/lib/chat-text";
import {looksLikePhotoRequest} from "@/lib/photo-request-intent";
import type {RequestedPhoto} from "@/lib/requested-photos";
import {clearChatSnapshots,readChatSnapshot,writeChatSnapshot} from "./session-chat-cache";
import {useConversationScroll} from "./use-conversation-scroll";
import {updateInbox} from "./inbox-client";
import {MessengerIcon,MessengerTabs,ScreenHeader} from "./messenger-ui";

type Message =
  | {
      role: "user" | "assistant";
      type: "text";
      text: string;
      source?: "text" | "voice" | "life" | "kindroid";
      deliveryId?: string;
      clientKey?: string;
      createdAt?: string;
      request?: RequestedPhoto;
    }
  | {
      role: "assistant";
      type: "image";
      image: string;
      source?: "photo";
      deliveryId?: string;
      createdAt?: string;
    };

type Activity = "idle" | "typing" | "photo";

function localDay(timestamp:string) {
  return new Date(timestamp).toLocaleDateString([], {dateStyle:"medium"});
}

export default function ErikaChat({callsOnly=false}:{callsOnly?:boolean}) {
  const [callHistory,setCallHistory] = useState<string[]>([]);
  useEffect(()=>{
    try {setCallHistory(JSON.parse(localStorage.getItem("erika-calls") ?? "[]"));} catch {}
  },[]);
  const [photo,setPhoto] = useState("");
  const [playback,setPlayback] = useState<string>();
  const [photoJobs,setPhotoJobs]=useState<RequestedPhoto[]>(()=>readChatSnapshot<RequestedPhoto[]>("erika:photos") ?? []);
  const [older,setOlder]=useState<string|undefined>(()=>readChatSnapshot<string>("erika:cursor"));
  const [paging,setPaging]=useState(false);
  const [savingText,setSavingText]=useState(false);
  const observedDirect=useRef(new Set<string>());
  const directPending=useRef<string|null>(null);
  const textSequence=useRef(0);
  const textAttempt=useRef<{text:string;id:string}|null>(null);
  const photoAttempt=useRef<{request:string;id:string}|null>(null);
  const [messages,setMessages]=useState<Message[]>(()=>readChatSnapshot<Message[]>("erika:recent") ?? []);
  const [historyLoaded,setHistoryLoaded]=useState(()=>!!readChatSnapshot<Message[]>("erika:recent"));

  const [availabilityNote, setAvailabilityNote] = useState("");
  const [input, setInput] = useState("");
  const [activity, setActivity] = useState<Activity>("idle");

  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceConnecting, setVoiceConnecting] = useState(false);

  const peerRef = useRef<RTCPeerConnection | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);

  const savedVoiceItemsRef = useRef<Set<string>>(new Set());
  const scroll=useConversationScroll("erika",historyLoaded && !callsOnly);
  const [unread,setUnread]=useState<{received:number;read_through:number;forced_unread:boolean}>();
  const seen=useRef(-1);

  useEffect(()=>{
    if (!scroll.atLatest || photo || !unread || document.visibilityState!=="visible" ||
        (unread.read_through>=unread.received && !unread.forced_unread) || seen.current===unread.received) return;
    seen.current=unread.received;
    void updateInbox("erika",{seen:unread.received,unread:false}).catch(()=>{seen.current=-1;});
  },[scroll.atLatest,unread,photo]);

  function convertMessages(rows:unknown[]):Message[] {
    return rows.flatMap((row:any):Message[]=>{
      const common={createdAt:row.created_at,deliveryId:String(row.id)};
      if (row.type==="image" && row.role==="assistant" && typeof row.image==="string") {
        return [{...common,role:"assistant",type:"image",image:row.image,source:"photo"}];
      }
      if (row.type!=="text" || !["assistant","user"].includes(row.role) || typeof row.text!=="string" ||
          (row.role==="assistant" && !displayableChatText(row.text))) return [];
      return [{...common,role:row.role,type:"text",text:row.text,source:row.source ?? "text",clientKey:row.metadata?.erika_source_id}];
    });
  }

  useEffect(()=>{
    if (callsOnly) return;
    const controller=new AbortController();
    let loading=false;
    let loaded=false;
    async function refresh(initial=false) {
      if (loading || document.visibilityState!=="visible") return;
      loading=true;
      try {
        const response=await fetch("/api/messages?"+(initial ? "page=recent" : "source=updates"),{cache:"no-store",signal:controller.signal});
        if (!response.ok) {
          if (response.status===401) clearChatSnapshots();
          if (initial && !readChatSnapshot("erika:recent")) setAvailabilityNote("Messages could not be loaded.");
          return;
        }
        const payload=await response.json();
        if (controller.signal.aborted) return;
        const incoming=convertMessages(payload.messages ?? []);
        const observedAt=Number(response.headers.get("X-Erika-Observed-At") ?? NaN);
        for (const row of incoming) {
          if (row.type!=="text" || !row.clientKey?.startsWith("direct-assistant:") ||
              observedDirect.current.has(row.clientKey)) continue;
          observedDirect.current.add(row.clientKey);
          const savedAt=Date.parse(row.createdAt ?? "");
          if (loaded && Number.isFinite(observedAt) && Number.isFinite(savedAt))
            console.info("direct_reply_delivery",{client_delivery_ms:Math.max(0,observedAt-savedAt)});
        }
        if (payload.direct?.request_id && directPending.current===payload.direct.request_id) {
          if (payload.direct.status==="failed") {
            setAvailabilityNote("Your message is saved, but Erika’s reply couldn’t load.");
            directPending.current=null;
          } else if (payload.direct.status==="done" && directPending.current) {
            setAvailabilityNote("");
            directPending.current=null;
          }
        }
        if (initial) {
          const firstLoad=!loaded;
          setMessages(current=>{
            const savedKeys=new Set(incoming.flatMap(row=>row.type==="text" && row.clientKey ? [row.clientKey] : []));
            const existing=firstLoad ? current.filter(row=>!row.deliveryId) : current;
            const rows=new Map<string,Message>();
            for (const row of existing) {
              if (row.type==="text" && row.clientKey && savedKeys.has(row.clientKey)) continue;
              rows.set(row.deliveryId ?? row.role+":"+row.createdAt,row);
            }
            for (const row of incoming) if (row.deliveryId) rows.set(row.deliveryId,row);
            return [...rows.values()];
          });
          if (firstLoad) setOlder(payload.nextBefore);
          loaded=true;
          writeChatSnapshot("erika:recent",incoming);
          writeChatSnapshot("erika:cursor",payload.nextBefore);
        } else {
          setMessages(current=>{
            const known=new Set(current.flatMap(row=>[row.deliveryId,row.type==="text" ? row.clientKey : undefined]));
            const next=incoming.filter(row=>!known.has(row.deliveryId) && !(row.type==="text" && row.clientKey && known.has(row.clientKey)) &&
              Date.now()-Date.parse(row.createdAt ?? "")<24*60*60000);
            return next.length ? [...current,...next] : current;
          });
          if (payload.messages?.some((row:any)=>row.metadata?.erika_source_id?.startsWith?.("deferred:") &&
              Date.now()-Date.parse(row.created_at)<60*60000)) setAvailabilityNote("");
        }
        if (payload.photos) {
          setPhotoJobs(previous=>JSON.stringify(previous)===JSON.stringify(payload.photos) ? previous : payload.photos);
          writeChatSnapshot("erika:photos",payload.photos);
        }
        if (payload.inbox) setUnread(payload.inbox);
      } catch {if (initial && !controller.signal.aborted) setAvailabilityNote("Messages could not be loaded.");}
      finally {loading=false;if (initial && !controller.signal.aborted) setHistoryLoaded(true);}
    }
    void refresh(true);
    const poll=()=>void refresh(!loaded);
    const reconnect=()=>void refresh(true);
    const timer=setInterval(poll,4000);
    document.addEventListener("visibilitychange",reconnect);
    window.addEventListener("online",reconnect);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",reconnect);window.removeEventListener("online",reconnect);};
  },[callsOnly]);

  async function loadEarlier() {
    if (!older || paging) return;
    setPaging(true);
    try {
      const response=await fetch("/api/messages?page=recent&before="+encodeURIComponent(older),{cache:"no-store"});
      if (!response.ok) throw Error();
      const payload=await response.json();
      scroll.preservePrepend();
      setMessages(rows=>[...convertMessages(payload.messages),...rows]);
      setOlder(payload.nextBefore);
    } catch {setAvailabilityNote("Older messages could not be loaded.");}
    finally {setPaging(false);}
  }

  // --------------------------------------------------
  // SAVE MESSAGE
  // --------------------------------------------------

  async function saveMessage(
    message: Message,
    metadata: Record<string, any> = {}
  ) {
    try {
      const response=await fetch("/api/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: message.role,
          type: message.type,
          text: message.type === "text" ? message.text : null,
          image: message.type === "image" ? message.image : null,
          source: message.type === "image" ? "photo" : message.source || "text",
          conversation_id: "main",
          metadata,
        }),
      });
      return response.ok;
    } catch (error) {
      console.error("Could not save message:", error);
      return false;
    }
  }

  // --------------------------------------------------
  // TEXT CHAT
  // --------------------------------------------------

  async function sendMessage() {
    const cleaned = input.trim();

    if (!cleaned || savingText || (activity!=="idle" && activity!=="typing")) return;

    if (looksLikePhotoRequest(cleaned)) {
      if (activity==="typing") return;
      const attempt=photoAttempt.current?.request===cleaned ? photoAttempt.current : {request:cleaned,id:crypto.randomUUID()};
      photoAttempt.current=attempt;
      setActivity("photo");
      setAvailabilityNote("");
      try {
        const job=await submitPhoto(attempt.id,"erika",cleaned);
        if (!job) return;
        scroll.scrollToLatest();
        setPhotoJobs(current=>[job,...current.filter(row=>row.id!==job.id)]);
        setInput("");
        photoAttempt.current=null;
      } catch {
        setAvailabilityNote("Photo request couldn’t be saved. Tap Send to retry.");
      } finally {setActivity("idle");}
      return;
    }
    const sequence=++textSequence.current;
    const textRequest=textAttempt.current?.text===cleaned ? textAttempt.current : {text:cleaned,id:crypto.randomUUID()};
    textAttempt.current=textRequest;
    const userMessage: Message = {
      role: "user",
      type: "text",
      text: cleaned,
      clientKey:"direct-user:"+textRequest.id,
      createdAt:new Date().toISOString(),
      source: "text",
    };

    scroll.scrollToLatest();
    setMessages(rows=>[...rows,userMessage]);
    setInput("");
    setActivity("typing");

    setSavingText(true);
    const saved=await saveMessage(userMessage,{client_request_id:textRequest.id});
    setSavingText(false);
    if (!saved) {
      setMessages(rows=>rows.filter(row=>row!==userMessage));
      setInput(cleaned);
      setAvailabilityNote("Message couldn’t be saved. Tap Send to retry.");
      setActivity("idle");
      return;
    }
    textAttempt.current=null;
    directPending.current=textRequest.id;
    try {
      const sent=performance.now();
      const chatResponse = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message:cleaned,
          requestId:textRequest.id,
        }),
      });

      const chatData = await chatResponse.json();
      const serverTime=chatResponse.headers.get("Server-Timing")?.match(/reply;dur=(\d+)/)?.[1];
      if (serverTime) console.info("reply_transport_timing",{client_delivery_ms:Math.max(0,Math.round(performance.now()-sent-Number(serverTime)))});
      if (sequence!==textSequence.current) return;

      if (chatData.type === "deferred" && chatResponse.ok) {
        setAvailabilityNote("");
        return;
      }
      setAvailabilityNote("");

      if (!chatResponse.ok) {
        if (chatData.code==="budget_or_duplicate") {
          directPending.current=null;
          setAvailabilityNote("Text allowance is unavailable or this message was already processed. Your message is saved.");
          return;
        }
        throw new Error(chatData.error || "Chat request failed");
      }

      // -------------------------
      // NORMAL TEXT
      // -------------------------

      if (chatData.type==="silent" || chatData.type==="superseded") {directPending.current=null;return;}
      if (chatData.type === "text") {
        observedDirect.current.add("direct-assistant:"+textRequest.id);
        directPending.current=null;
        const assistantMessage: Message = {
          role: "assistant",
          type: "text",
          text: chatData.message,
          clientKey:"direct-assistant:"+textRequest.id,
          createdAt:new Date().toISOString(),
          source: "text",
        };

        setMessages(current=>current.some(row=>row.type==="text" && row.clientKey===assistantMessage.clientKey) ?
          current : [...current,assistantMessage]);
        return;
      }

      throw new Error("Unexpected chat reply");
    } catch {
      if (sequence===textSequence.current) setAvailabilityNote("Your message is saved, but Erika’s reply couldn’t load.");
    } finally {
      if (sequence===textSequence.current) setActivity("idle");
    }
  }

  // --------------------------------------------------
  // REALTIME VOICE EVENTS
  // --------------------------------------------------

  async function handleRealtimeEvent(event: any) {
    try {
      // -------------------------
      // YOUR VOICE
      // -------------------------

      if (
        event.type ===
          "conversation.item.input_audio_transcription.completed" &&
        event.transcript
      ) {
        const transcript = event.transcript.trim();
        if (!transcript) return;

        const key = event.item_id || `user-${transcript}`;

        if (savedVoiceItemsRef.current.has(key)) return;
        savedVoiceItemsRef.current.add(key);

        const message: Message = {
          role: "user",
          type: "text",
          text: transcript,
          source: "voice",
        };

        setMessages((current) => [...current, message]);
        await saveMessage(message, {
          realtime_item_id: event.item_id || null,
        });

        return;
      }

      // -------------------------
      // ERIKA'S VOICE
      // -------------------------

      if (
        (event.type === "response.output_audio_transcript.done" ||
          event.type === "response.audio_transcript.done") &&
        event.transcript
      ) {
        const transcript = event.transcript.trim();
        if (!transcript) return;

        const key =
          event.item_id || event.response_id || `assistant-${transcript}`;

        if (savedVoiceItemsRef.current.has(key)) return;
        savedVoiceItemsRef.current.add(key);

        const message: Message = {
          role: "assistant",
          type: "text",
          text: transcript,
          source: "voice",
        };

        setMessages((current) => [...current, message]);
        await saveMessage(message, {
          realtime_item_id: event.item_id || null,
          realtime_response_id: event.response_id || null,
        });

        return;
      }
    } catch (error) {
      console.error("Realtime event handling error:", error);
    }
  }

  // --------------------------------------------------
  // START VOICE
  // --------------------------------------------------

  async function startVoice() {
    if (voiceActive || voiceConnecting) return;

    setVoiceConnecting(true);
    savedVoiceItemsRef.current.clear();

    try {
      const tokenResponse = await fetch("/api/realtime", { method: "POST" });
      const tokenData = await tokenResponse.json();

      if (!tokenResponse.ok || !tokenData.value) {
        throw new Error(tokenData.error || "Could not get voice token");
      }

      const ephemeralKey = tokenData.value;
      const pc = new RTCPeerConnection();
      peerRef.current = pc;
      pc.addEventListener("connectionstatechange",function rememberConnection() {
        if (pc.connectionState!=="connected") return;
        pc.removeEventListener("connectionstatechange",rememberConnection);
        const now = new Date().toISOString();
        setCallHistory(previous=>{
          const updated = [now,...previous].slice(0,30);
          try {localStorage.setItem("erika-calls",JSON.stringify(updated));} catch {}
          return updated;
        });
      });

      // Erika audio output
      const audio = document.createElement("audio");
      audio.autoplay = true;
      audio.setAttribute("playsinline", "true");
      audioRef.current = audio;

      pc.ontrack = (event) => {
        audio.srcObject = event.streams[0];
        audio.play().catch((error) => {
          console.error("Audio play error:", error);
        });
      };

      // Microphone
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      micStreamRef.current = micStream;

      for (const track of micStream.getTracks()) {
        pc.addTrack(track, micStream);
      }

      // Data channel
      const dataChannel = pc.createDataChannel("oai-events");
      dataChannelRef.current = dataChannel;

      dataChannel.onopen = () => {
        console.log("Realtime voice connected");
      };

      dataChannel.onmessage = async (messageEvent) => {
        try {
          const realtimeEvent = JSON.parse(messageEvent.data);
          await handleRealtimeEvent(realtimeEvent);
        } catch (error) {
          console.error("Realtime event parse error:", error);
        }
      };

      dataChannel.onerror = (event) => {
        console.error("Realtime channel error:", event);
      };

      // WebRTC connection
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (!offer.sdp) {
        throw new Error("Missing WebRTC offer");
      }

      const realtimeResponse = await fetch(
        "https://api.openai.com/v1/realtime/calls",
        {
          method: "POST",
          body: offer.sdp,
          headers: {
            Authorization: `Bearer ${ephemeralKey}`,
            "Content-Type": "application/sdp",
          },
        }
      );

      if (!realtimeResponse.ok) {
        throw new Error(await realtimeResponse.text());
      }

      const answerSdp = await realtimeResponse.text();

      await pc.setRemoteDescription({
        type: "answer",
        sdp: answerSdp,
      });

      setVoiceActive(true);
    } catch (error) {
      console.error("Voice connection error:", error);
      stopVoice();
      alert("Voice couldn't connect. Try again.");
    } finally {
      setVoiceConnecting(false);
    }
  }

  // --------------------------------------------------
  // STOP VOICE
  // --------------------------------------------------

  function stopVoice() {
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (dataChannelRef.current) {
      dataChannelRef.current.close();
      dataChannelRef.current = null;
    }

    if (peerRef.current) {
      peerRef.current.close();
      peerRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.srcObject = null;
      audioRef.current = null;
    }

    setVoiceActive(false);
    setVoiceConnecting(false);
  }

  // --------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------

  if (!callsOnly && !historyLoaded) {
    return (
      <main className="min-h-[100dvh] bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-16 w-16 rounded-full bg-white/10 flex items-center justify-center text-2xl font-semibold">
            E
          </div>
          <p className="text-white/50">Loading Erika...</p>
        </div>
      </main>
    );
  }

  // --------------------------------------------------
  // CALL SCREEN
  // --------------------------------------------------

  if (voiceActive || voiceConnecting) {
    return (
      <main className="chat-shell user-surface items-center justify-between px-5 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="contact-profile flex w-full flex-col items-center gap-4 rounded-3xl bg-[var(--panel)] p-8">
          <ContactAvatar name="Erika"/>
          <h1 className="text-xl font-semibold">Erika</h1>
          <p role="status" className="text-sm text-[var(--hint)]">{voiceConnecting ? "Connecting…" : "AI voice call"}</p>
        </div>
        <button onClick={stopVoice} className="flex min-h-12 items-center gap-2 rounded-full bg-red-700 px-6 text-white"><MessengerIcon name="call"/>End call</button>
      </main>
    );
  }

  if (callsOnly) return <main className="chat-shell user-surface">
    <ScreenHeader title="Calls"/>
    <div className="chat-scroll space-y-4">
      <button onClick={startVoice} className="settings-row settings-group w-full text-left"><ContactAvatar name="Erika"/><strong className="flex-1">Call Erika</strong><MessengerIcon name="call"/></button>
      <h2 className="text-sm font-semibold text-[var(--hint)]">Recent calls on this device</h2>
      {callHistory.length ? <ul className="settings-group">{callHistory.map(at=><li key={at} className="settings-row">
        <ContactAvatar name="Erika"/><span className="flex-1">Erika</span><time dateTime={at} className="text-xs text-[var(--hint)]">{new Date(at).toLocaleString([], {dateStyle:"medium",timeStyle:"short"})}</time>
      </li>)}</ul> : <p className="text-sm text-[var(--hint)]">No recent calls.</p>}
    </div>
    <MessengerTabs active="Calls"/>
  </main>;

  // --------------------------------------------------
  // NORMAL CHAT SCREEN
  // --------------------------------------------------

  const timeline:Message[]=[...messages,...photoJobs.flatMap((job):Message[]=>[
    ...(job.origin!=="spontaneous" ? [{role:"user" as const,type:"text" as const,text:job.request_text,request:job,createdAt:job.created_at,deliveryId:"request:"+job.id}] : []),
    ...(job.image_path && job.delivered_at ? [{role:"assistant" as const,type:"image" as const,image:job.image_path,createdAt:job.delivered_at,deliveryId:"photo:"+job.id}] : []),
  ])].sort((a,b)=>(a.createdAt ?? "9999").localeCompare(b.createdAt ?? "9999"));

  return (
    <main className="chat-shell user-surface">
      <header className="screen-header">
        <Link href="/threads" className="icon-control" aria-label="Back to chats"><MessengerIcon name="back"/></Link>
        <Link href="/contacts?person=erika" className="flex min-w-0 flex-1 items-center gap-2.5"><ContactAvatar name="Erika"/><h1>Erika</h1></Link>
        <button onClick={startVoice} aria-label="Call Erika" className="icon-control"><MessengerIcon name="call"/></button>
      </header>
      <section ref={scroll.list} onScroll={scroll.onScroll} className="chat-scroll" aria-label="Conversation with Erika">
        <div ref={scroll.content} className="space-y-2">
        {older && <button type="button" disabled={paging} className="mx-auto block rounded-full px-3 py-2 text-sm text-[var(--accent)]"
          onClick={()=>void loadEarlier()}>{paging ? "Loading…" : "Earlier messages"}</button>}
        {timeline.map((message, index)=>{
          const day = message.createdAt && localDay(message.createdAt);
          const previous = timeline[index-1];
          const next = timeline[index+1];
          const showDay = day && (!previous?.createdAt || localDay(previous.createdAt)!==day);
          const grouped=message.type==="text" && previous?.type==="text" && previous.role===message.role &&
            !previous.request && !message.request && isSameMessageGroup(previous.createdAt,message.createdAt);
          const continues=message.type==="text" && next?.type==="text" && next.role===message.role &&
            !next.request && !message.request && isSameMessageGroup(message.createdAt,next.createdAt);
          const key=(message.type==="text" ? message.clientKey : undefined) ?? message.deliveryId ?? message.role+":"+(message.createdAt ?? index);
          return <div key={key} data-grouped={grouped}>
          {showDay && <p className="message-day">{day}</p>}
          {message.type==="image" ?
          <button type="button" aria-label="Open photo" className="block overflow-hidden rounded-2xl" onClick={()=>setPhoto(message.image)}>
            <img src={/^\/api\/photos\/[a-z0-9_.%-]+$/i.test(message.image) ? message.image+"?thumb=1" : message.image} decoding="async" loading="lazy" alt="Photo from Erika" className="chat-photo-thumb"/>
          </button>
          : <article className="flex flex-col">
            <p className={"chat-bubble "+(message.role==="user" ? "chat-outgoing" : "chat-incoming")}
              onContextMenu={message.role==="assistant" && message.text.trim() && message.text.length<=1000 ? event=>{event.preventDefault();setPlayback(key);} : undefined}
              tabIndex={message.role==="assistant" && message.text.length<=1000 ? 0 : undefined}
              onKeyDown={event=>{if (message.role==="assistant" && message.text.trim() && message.text.length<=1000 && (event.key==="Enter" || event.key==="ContextMenu" || (event.shiftKey && event.key==="F10"))) {event.preventDefault();setPlayback(key);}}}>
              {message.text}
            </p>
            {message.request && <RequestedPhotoStatus job={message.request}/>}
            {playback===key && <div className="mt-1 flex w-fit items-start gap-2 rounded-xl border border-neutral-500/30 px-3 pb-2">
              <ListenToReply text={message.text}/>
              <button type="button" aria-label="Close playback actions" className="mt-2 text-sm" onClick={()=>setPlayback(undefined)}>×</button>
            </div>}
            {message.createdAt && !continues && <time dateTime={message.createdAt} className={"message-time "+(message.role==="user" ? "text-right" : "")}>
              {new Date(message.createdAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}
            </time>}
          </article>}
          </div>;
        })}
        {activity==="typing" && <TypingDots name="Erika"/>}
        {activity==="photo" && <p className="text-right text-xs text-[var(--hint)]" role="status">Saving photo request…</p>}
        </div>
      </section>
      {!scroll.atLatest && <button type="button" className="chat-jump" onClick={scroll.scrollToLatest}>Latest messages</button>}
      {photo && <PhotoViewer src={photo} close={()=>setPhoto("")}/>}
      {availabilityNote && <p role="status" className="px-4 py-1 text-sm opacity-70">{availabilityNote}</p>}
      <form className="chat-composer" onSubmit={event=>{event.preventDefault();void sendMessage();}}>
        <Link href="/photos" aria-label="Photo gallery" className="icon-control !min-w-9"><MessengerIcon name="photos"/></Link>
        <textarea aria-label="Message" maxLength={1600} value={input} onChange={event=>setInput(event.target.value)}
          onKeyDown={event=>{if (event.key==="Enter" && !event.shiftKey && !event.nativeEvent.isComposing){event.preventDefault();void sendMessage();}}}
          rows={1} placeholder="Message" className="max-h-32 min-w-0 flex-1 resize-none rounded-full border border-neutral-500/40 px-4 py-2"/>
        <VoiceDraft compact onTranscript={text=>setInput(current=>current ? current+" "+text : text)}/>
        <button aria-label="Send" disabled={savingText || (activity!=="idle" && activity!=="typing") || !input.trim()} className="size-9 shrink-0 rounded-full bg-blue-600 text-xl text-white disabled:opacity-40">↑</button>
      </form>
    </main>
  );
}
