"use client";

import { useEffect, useRef, useState } from "react";
import { ListenToReply, VoiceDraft } from "./voice-tools";
import {ContactAvatar,PhotoViewer,TypingDots} from "./thread-ui";
import Link from "next/link";
import {RequestedPhotoStatus,submitPhoto} from "./requested-photo-ui";
import {displayableChatText} from "@/lib/chat-text";
import {looksLikePhotoRequest} from "@/lib/photo-request-intent";
import type {RequestedPhoto} from "@/lib/requested-photos";
import {updateInbox} from "./inbox-client";
import {MessengerIcon,MessengerTabs,ScreenHeader} from "./messenger-ui";

type Message =
  | {
      role: "user" | "assistant";
      type: "text";
      text: string;
      source?: "text" | "voice" | "life" | "kindroid";
      deliveryId?: string;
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
  const [playback,setPlayback] = useState<number>();
  const [photoJobs,setPhotoJobs]=useState<RequestedPhoto[]>([]);
  const photoAttempt=useRef<{request:string;id:string}|null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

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
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // --------------------------------------------------
  // AUTO SCROLL
  // --------------------------------------------------

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, activity]);

  // --------------------------------------------------
  // LOAD SAVED HISTORY
  // --------------------------------------------------

  useEffect(() => {
    if (callsOnly) return;
    async function loadHistory() {
      try {
        const response = await fetch("/api/messages", {
          cache: "no-store",
        });

        const data = await response.json();

        if (
          response.ok &&
          Array.isArray(data.messages) &&
          data.messages.length > 0
        ) {
          const loaded: Message[] = data.messages
            .map((message: any) => {
              if (
                message.type === "text" &&
                (message.role === "user" || message.role === "assistant")
              ) {
                if (message.role==="assistant" && !displayableChatText(message.text)) return null;
                return {
                  role: message.role,
                  createdAt:message.created_at,
                  type: "text",
                  text: message.text || "",
                  source: message.source || "text",
                  deliveryId: message.source === "life" ? String(message.id) : undefined,
                } as Message;
              }

              if (
                message.type === "image" &&
                message.role === "assistant" &&
                message.image
              ) {
                return {
                  role: "assistant",
                  createdAt:message.created_at,
                  type: "image",
                  image: message.image,
                  source: "photo",
                  deliveryId: message.source === "life" ? String(message.id) : undefined,
                } as Message;
              }

              return null;
            })
            .filter(Boolean) as Message[];

          setMessages(loaded);
          if (data.inbox && document.visibilityState==="visible") {
            void updateInbox("erika",{seen:data.inbox.received,unread:false}).catch(()=>undefined);
          }
        } else if (!response.ok) {
          setAvailabilityNote("Messages could not be loaded.");
        }
      } catch {
        setAvailabilityNote("Messages could not be loaded.");
      } finally {
        setHistoryLoaded(true);
      }
    }

    loadHistory();
  }, [callsOnly]);

  useEffect(() => {
    if (!historyLoaded || activity !== "idle" || voiceActive || voiceConnecting) return;
    const controller = new AbortController();
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/messages?source=life", { cache:"no-store", signal:controller.signal });
        if (!response.ok) return;
        const { messages: incoming,inbox } = await response.json();
        if (!Array.isArray(incoming) || controller.signal.aborted) return;
        if (inbox && (inbox.received>inbox.read_through || inbox.forced_unread)) {
          void updateInbox("erika",{seen:inbox.received,unread:false}).catch(()=>undefined);
        }
        if (incoming.some(row => typeof row.metadata?.erika_source_id === "string" && row.metadata.erika_source_id.startsWith("deferred:") && Date.now() - Date.parse(row.created_at) < 60 * 60 * 1000)) setAvailabilityNote("");
        setMessages(current => {
          const known = new Set(current.map(message => message.deliveryId));
          const updated = [...current];
          for (const row of incoming) {
            const id = String(row.id);
            if (known.has(id) || row.role !== "assistant") continue;
            if (Date.now() - Date.parse(row.created_at) > 24 * 60 * 60 * 1000) continue;
            if (row.type === "image" && typeof row.image === "string") updated.push({role:"assistant",type:"image",image:row.image,source:"photo",deliveryId:id});
            else if (row.type === "text" && typeof row.text === "string") updated.push({role:"assistant",type:"text",text:row.text,source:"life",deliveryId:id});
            known.add(id);
          }
          return updated.length === current.length ? current : updated;
        });
      } catch { /* The next refresh will retry. */ }
    }
    void refresh();
    const timer = setInterval(refresh,4500);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
    };
  }, [historyLoaded, activity, voiceActive, voiceConnecting]);

  useEffect(()=>{
    if (callsOnly) return;
    const controller=new AbortController();
    async function poll() {
      if (document.visibilityState!=="visible") return;
      try {
        const response=await fetch("/api/threads/photo?thread=erika",{cache:"no-store",signal:controller.signal});
        if (!response.ok) return;
        const {photos}=await response.json();
        if (!controller.signal.aborted) setPhotoJobs(photos);
      } catch {}
    }
    void poll();
    const timer=setInterval(()=>void poll(),2500);
    document.addEventListener("visibilitychange",poll);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",poll);};
  },[callsOnly]);

  // --------------------------------------------------
  // SAVE MESSAGE
  // --------------------------------------------------

  async function saveMessage(
    message: Message,
    metadata: Record<string, any> = {}
  ) {
    try {
      await fetch("/api/messages", {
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
    } catch (error) {
      console.error("Could not save message:", error);
    }
  }

  // --------------------------------------------------
  // TEXT CHAT
  // --------------------------------------------------

  async function sendMessage() {
    const cleaned = input.trim();

    if (!cleaned || activity !== "idle") return;

    if (looksLikePhotoRequest(cleaned)) {
      const attempt=photoAttempt.current?.request===cleaned ? photoAttempt.current : {request:cleaned,id:crypto.randomUUID()};
      photoAttempt.current=attempt;
      setActivity("photo");
      setAvailabilityNote("");
      try {
        const job=await submitPhoto(attempt.id,"erika",cleaned);
        setPhotoJobs(current=>[job,...current.filter(row=>row.id!==job.id)]);
        setInput("");
        photoAttempt.current=null;
      } catch {
        setAvailabilityNote("Photo request couldn’t be saved. Tap Send to retry.");
      } finally {setActivity("idle");}
      return;
    }
    const userMessage: Message = {
      role: "user",
      type: "text",
      text: cleaned,
      source: "text",
    };

    const newMessages = [...messages, userMessage];

    setMessages(newMessages);
    setInput("");
    setActivity("typing");

    await saveMessage(userMessage);

    try {
      const textHistory = newMessages
        .filter((message) => message.type === "text")
        .slice(-40)
        .map((message) => ({
          role: message.role,
          content: message.type === "text" ? message.text : "",
        }));

      const chatResponse = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: textHistory,
        }),
      });

      const chatData = await chatResponse.json();

      if (chatData.type === "deferred" && chatResponse.ok) {
        setAvailabilityNote(chatData.message);
        return;
      }
      setAvailabilityNote("");

      if (!chatResponse.ok) {
        throw new Error(chatData.error || "Chat request failed");
      }

      // -------------------------
      // NORMAL TEXT
      // -------------------------

      if (chatData.type === "text") {
        const assistantMessage: Message = {
          role: "assistant",
          type: "text",
          text: chatData.message,
          source: "text",
        };

        setMessages((current) => [...current, assistantMessage]);
        await saveMessage(assistantMessage);
        return;
      }

      throw new Error("Unexpected chat reply");
    } catch {
      setAvailabilityNote("Reply unavailable. Try sending again.");
    } finally {
      setActivity("idle");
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
      <main className="chat-shell items-center justify-between px-5 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="contact-profile flex w-full flex-col items-center gap-4 rounded-3xl bg-[var(--panel)] p-8">
          <ContactAvatar name="Erika"/>
          <h1 className="text-xl font-semibold">Erika</h1>
          <p role="status" className="text-sm text-[var(--hint)]">{voiceConnecting ? "Connecting…" : "AI voice call"}</p>
        </div>
        <button onClick={stopVoice} className="flex min-h-12 items-center gap-2 rounded-full bg-red-700 px-6 text-white"><MessengerIcon name="call"/>End call</button>
      </main>
    );
  }

  if (callsOnly) return <main className="chat-shell">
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
    {role:"user",type:"text",text:job.request_text,request:job,createdAt:job.created_at},
    ...(job.image_path && job.delivered_at ? [{role:"assistant" as const,type:"image" as const,image:job.image_path,createdAt:job.delivered_at}] : []),
  ])].sort((a,b)=>(a.createdAt ?? "9999").localeCompare(b.createdAt ?? "9999"));

  return (
    <main className="chat-shell">
      <header className="screen-header">
        <Link href="/threads" className="icon-control" aria-label="Back to chats"><MessengerIcon name="back"/></Link>
        <Link href="/contacts?person=erika" className="flex min-w-0 flex-1 items-center gap-2.5"><ContactAvatar name="Erika"/><h1>Erika</h1></Link>
        <button onClick={startVoice} aria-label="Call Erika" className="icon-control"><MessengerIcon name="call"/></button>
      </header>
      <section className="chat-scroll space-y-2" aria-label="Conversation with Erika">
        {timeline.map((message, index)=>{
          const day = message.createdAt && localDay(message.createdAt);
          const previous = timeline[index-1]?.createdAt;
          const showDay = day && (!previous || localDay(previous)!==day);
          return <div key={index}>
          {showDay && <p className="message-day">{day}</p>}
          {message.type==="image" ?
          <button type="button" aria-label="Open photo" className="block overflow-hidden rounded-2xl" onClick={()=>setPhoto(message.image)}>
            <img src={message.image} alt="Photo from Erika" className="max-h-60 w-40 object-cover"/>
          </button>
          : <article className="flex flex-col">
            <p className={"chat-bubble "+(message.role==="user" ? "chat-outgoing" : "chat-incoming")}
              onContextMenu={message.role==="assistant" && message.text.trim() && message.text.length<=1000 ? event=>{event.preventDefault();setPlayback(index);} : undefined}
              tabIndex={message.role==="assistant" && message.text.length<=1000 ? 0 : undefined}
              onKeyDown={event=>{if (message.role==="assistant" && message.text.trim() && message.text.length<=1000 && (event.key==="Enter" || event.key==="ContextMenu" || (event.shiftKey && event.key==="F10"))) {event.preventDefault();setPlayback(index);}}}>
              {message.text}
            </p>
            {message.request && <RequestedPhotoStatus job={message.request}/>}
            {playback===index && <div className="mt-1 flex w-fit items-start gap-2 rounded-xl border border-neutral-500/30 px-3 pb-2">
              <ListenToReply text={message.text}/>
              <button type="button" aria-label="Close playback actions" className="mt-2 text-sm" onClick={()=>setPlayback(undefined)}>×</button>
            </div>}
            {message.createdAt && <time dateTime={message.createdAt} className={"text-[10px] text-[var(--hint)] "+(message.role==="user" ? "text-right" : "")}>
              {new Date(message.createdAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}
            </time>}
          </article>}
          </div>;
        })}
        {activity==="typing" && <TypingDots name="Erika"/>}
        {activity==="photo" && <p className="text-right text-xs text-[var(--hint)]" role="status">Saving photo request…</p>}
        <div ref={messagesEndRef}/>
      </section>
      {photo && <PhotoViewer src={photo} close={()=>setPhoto("")}/>}
      {availabilityNote && <p role="status" className="px-4 py-1 text-sm opacity-70">{availabilityNote}</p>}
      <form className="chat-composer" onSubmit={event=>{event.preventDefault();void sendMessage();}}>
        <Link href="/photos" aria-label="Photo gallery" className="icon-control !min-w-9"><MessengerIcon name="photos"/></Link>
        <textarea aria-label="Message" value={input} onChange={event=>setInput(event.target.value)}
          onKeyDown={event=>{if (event.key==="Enter" && !event.shiftKey && !event.nativeEvent.isComposing){event.preventDefault();void sendMessage();}}}
          rows={1} placeholder="Message" className="max-h-32 min-w-0 flex-1 resize-none rounded-full border border-neutral-500/40 px-4 py-2"/>
        <VoiceDraft compact onTranscript={text=>setInput(current=>current ? current+" "+text : text)}/>
        <button aria-label="Send" disabled={activity!=="idle" || !input.trim()} className="size-9 shrink-0 rounded-full bg-blue-600 text-xl text-white disabled:opacity-40">↑</button>
      </form>
    </main>
  );
}
