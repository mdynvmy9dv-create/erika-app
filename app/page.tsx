"use client";

import { useEffect, useRef, useState } from "react";
import { ListenToReply, VoiceDraft } from "./voice-tools";
import {ContactAvatar,TypingDots} from "./thread-ui";
import Link from "next/link";

type Message =
  | {
      role: "user" | "assistant";
      type: "text";
      text: string;
      source?: "text" | "voice" | "life" | "kindroid";
      deliveryId?: string;
    }
  | {
      role: "assistant";
      type: "image";
      image: string;
      source?: "photo";
      deliveryId?: string;
    };

type Activity = "idle" | "typing" | "photo";

export default function Home() {
  const [photo,setPhoto] = useState("");
  const [playback,setPlayback] = useState<number>();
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
                return {
                  role: message.role,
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
        } else {
          setMessages([
            {
              role: "assistant",
              type: "text",
              text: "Hey. I’m Erika. What are you up to?",
              source: "text",
            },
          ]);
        }
      } catch (error) {
        console.error("Could not load history:", error);

        setMessages([
          {
            role: "assistant",
            type: "text",
            text: "Hey. I’m Erika. What are you up to?",
            source: "text",
          },
        ]);
      } finally {
        setHistoryLoaded(true);
      }
    }

    loadHistory();
  }, []);

  useEffect(() => {
    if (!historyLoaded || activity !== "idle" || voiceActive || voiceConnecting) return;
    const controller = new AbortController();
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/messages?source=life", { cache:"no-store", signal:controller.signal });
        if (!response.ok) return;
        const { messages: incoming } = await response.json();
        if (!Array.isArray(incoming) || controller.signal.aborted) return;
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
    const timer = setInterval(refresh,45000);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange",refresh);
    };
  }, [historyLoaded, activity, voiceActive, voiceConnecting]);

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

      // -------------------------
      // PHOTO
      // -------------------------

      if (chatData.type === "photo") {
        if (chatData.message) {
          const beforePhotoMessage: Message = {
            role: "assistant",
            type: "text",
            text: chatData.message,
            source: "text",
          };

          setMessages((current) => [...current, beforePhotoMessage]);
          await saveMessage(beforePhotoMessage);
        }

        setActivity("photo");

        // More defensive prompt extraction
        let photoPrompt =
          chatData.photo_prompt ||
          chatData.photoPrompt ||
          cleaned;

        photoPrompt = (photoPrompt || "").toString().trim();

        if (!photoPrompt) {
          console.error("No photo prompt available", chatData);
          throw new Error("No photo prompt received from chat");
        }

        const photoResponse = await fetch("/api/photo", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            prompt: chatData.photo_request ? chatData.photo_prompt : photoPrompt,
            photoRequest: chatData.photo_request,
            requestId: crypto.randomUUID(),
          }),
        });

        const photoData = await photoResponse.json();

        const returnedImage = photoData.image ?? photoData.imageUrl;

        if (!photoResponse.ok || !returnedImage) {
          throw new Error(photoData.error || "Photo generation failed");
        }

        const imageMessage: Message = {
          role: "assistant",
          type: "image",
          image: returnedImage,
          source: "photo",
        };

        setMessages((current) => [...current, imageMessage]);

        await saveMessage(imageMessage, photoData.metadata || {
          prompt: photoPrompt,
        });

        return;
      }

      throw new Error("Unknown response type");
    } catch (error) {
      console.error(error);

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          type: "text",
          text: "I had trouble connecting. Try again.",
          source: "text",
        },
      ]);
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

  if (!historyLoaded) {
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
      <main className="min-h-[100dvh] bg-black text-white flex flex-col items-center justify-between px-6 py-14">
        <div className="text-center">
          <p className="text-sm text-white/50">Erika</p>
          <p className="mt-1 text-lg">
            {voiceConnecting ? "Connecting..." : "Voice connected"}
          </p>
        </div>

        <div className="flex flex-col items-center">
          <div
            className={
              voiceActive
                ? "h-40 w-40 rounded-full bg-white/10 flex items-center justify-center animate-pulse"
                : "h-40 w-40 rounded-full bg-white/10 flex items-center justify-center"
            }
          >
            <div className="h-32 w-32 rounded-full bg-white/10 flex items-center justify-center text-5xl font-semibold">
              E
            </div>
          </div>

          <p className="mt-8 text-white/50">
            {voiceConnecting ? "Starting call..." : "Talk naturally"}
          </p>
        </div>

        <button
          onClick={stopVoice}
          className="rounded-full bg-red-600 px-8 py-4 text-lg font-semibold"
        >
          End call
        </button>
      </main>
    );
  }

  // --------------------------------------------------
  // NORMAL CHAT SCREEN
  // --------------------------------------------------

  return (
    <main className="chat-shell">
      <header className="chat-header grid grid-cols-[1fr_auto_1fr] items-center">
        <Link href="/threads" className="justify-self-start text-blue-600 dark:text-blue-400">‹ Messages</Link>
        <div className="flex flex-col items-center gap-1"><ContactAvatar name="Erika"/><h1 className="text-xs font-semibold">Erika</h1></div>
        <button onClick={startVoice} className="justify-self-end rounded-full px-3 py-2 text-sm text-blue-600 dark:text-blue-400">Call</button>
      </header>
      <section className="chat-scroll space-y-2" aria-label="Conversation with Erika">
        {messages.map((message, index)=>message.type==="image" ?
          <button key={index} type="button" aria-label="Open photo" className="block overflow-hidden rounded-2xl" onClick={()=>setPhoto(message.image)}>
            <img src={message.image} alt="Photo from Erika" className="max-h-60 w-40 object-cover"/>
          </button>
          : <article key={index} className="flex flex-col">
            <p className={"chat-bubble "+(message.role==="user" ? "chat-outgoing" : "chat-incoming")}
              onContextMenu={message.role==="assistant" && message.text.trim() && message.text.length<=1000 ? event=>{event.preventDefault();setPlayback(index);} : undefined}
              tabIndex={message.role==="assistant" && message.text.length<=1000 ? 0 : undefined}
              onKeyDown={event=>{if (message.role==="assistant" && (event.key==="ContextMenu" || (event.shiftKey && event.key==="F10"))) {event.preventDefault();setPlayback(index);}}}>
              {message.text}
            </p>
            {playback===index && <div className="mt-1 flex w-fit items-start gap-2 rounded-xl border border-neutral-500/30 px-3 pb-2">
              <ListenToReply text={message.text}/>
              <button type="button" aria-label="Close playback actions" className="mt-2 text-sm" onClick={()=>setPlayback(undefined)}>×</button>
            </div>}
          </article>)}
        {activity==="typing" && <TypingDots name="Erika"/>}
        {activity==="photo" && <p className="chat-bubble chat-incoming" role="status">Taking a photo…</p>}
        <div ref={messagesEndRef}/>
      </section>
      {photo && <div role="dialog" aria-modal="true" aria-label="Photo from Erika" className="fixed inset-0 z-50 grid place-items-center bg-black p-4"
        onKeyDown={event=>{if (event.key==="Escape") setPhoto("");}}>
        <img src={photo} alt="Photo from Erika" className="max-h-full max-w-full object-contain"/>
        <button autoFocus onClick={()=>setPhoto("")} className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-neutral-800 px-4 py-2 text-white">Done</button>
      </div>}
      {availabilityNote && <p role="status" className="px-4 py-1 text-sm opacity-70">{availabilityNote}</p>}
      <form className="chat-composer" onSubmit={event=>{event.preventDefault();void sendMessage();}}>
        <Link href="/photos" aria-label="Photo gallery" className="shrink-0 rounded-full px-2 text-xl text-blue-600 dark:text-blue-400">+</Link>
        <textarea aria-label="Message" value={input} onChange={event=>setInput(event.target.value)}
          onKeyDown={event=>{if (event.key==="Enter" && !event.shiftKey && !event.nativeEvent.isComposing){event.preventDefault();void sendMessage();}}}
          rows={1} placeholder="Message" className="max-h-32 min-w-0 flex-1 resize-none rounded-full border border-neutral-500/40 px-4 py-2"/>
        <VoiceDraft compact onTranscript={text=>setInput(current=>current ? current+" "+text : text)}/>
        <button aria-label="Send" disabled={activity!=="idle" || !input.trim()} className="size-9 shrink-0 rounded-full bg-blue-600 text-xl text-white disabled:opacity-40">↑</button>
      </form>
    </main>
  );
}
