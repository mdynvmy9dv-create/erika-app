"use client";
import { useEffect, useRef, useState } from "react";

export function VoiceDraft({ onTranscript, compact = false }: { onTranscript: (text: string) => void; compact?: boolean }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const microphone = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(false);
  const [status, setStatus] = useState<"idle" | "starting" | "recording" | "transcribing">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      microphone.current?.getTracks().forEach(track => track.stop());
    };
  }, []);

  async function begin() {
    setStatus("starting");
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      microphone.current = stream;
      const format = ["audio/webm", "audio/mp4", "audio/ogg"].find(type => MediaRecorder.isTypeSupported(type));
      if (!format) throw Error("Recording isn’t supported in this browser.");
      const recording = new MediaRecorder(stream, { mimeType: format });
      recorder.current = recording;
      const parts: Blob[] = [];
      recording.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      recording.onstop = async () => {
        clearTimeout(timer.current);
        stream.getTracks().forEach(track => track.stop());
        recorder.current = null;
        if (!mounted.current) return;
        setStatus("transcribing");
        try {
          const response = await fetch("/api/audio/transcribe", {
            method: "POST", headers: { "Content-Type": format }, body: new Blob(parts, {type:format}),
          });
          const data = await response.json();
          if (!response.ok || !data.text) throw Error(data.error || "No speech detected.");
          if (mounted.current) onTranscript(data.text);
        } catch (failure) {
          if (mounted.current) setError(failure instanceof Error ? failure.message : "Couldn’t transcribe audio.");
        } finally {
          if (mounted.current) setStatus("idle");
        }
      };
      recording.start();
      setStatus("recording");
      timer.current = setTimeout(() => { if (recording.state === "recording") recording.stop(); }, 30000);
    } catch {
      microphone.current?.getTracks().forEach(track => track.stop());
      setStatus("idle");
      setError("Microphone unavailable. Check browser permissions.");
    }
  }

  return <div className={compact ? "compact-dictation" : undefined}>
    <button type="button" onClick={status === "recording" ? () => recorder.current?.stop() : begin}
      aria-label={status === "recording" ? "Stop recording" : status==="transcribing" ? "Transcribing…" : "Dictate"}
      disabled={status === "starting" || status === "transcribing"}
      className="rounded-full bg-white/10 px-3 py-2 text-sm disabled:opacity-60">
      {status === "recording" ? (compact ? <span aria-hidden="true">■</span> : "Stop recording") : status === "transcribing" ? (compact ? <span aria-hidden="true">…</span> : "Transcribing…") : compact ? <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3"/></svg> : "Dictate"}
    </button>
    {error && <p role="status" className="text-xs text-red-300">{error}</p>}
  </div>;
}

export function ListenToReply({ text }: { text: string }) {
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (url) return <audio controls src={url} aria-label="AI-generated voice playback" className="mt-2 max-w-full" />;
  return <div className="mt-2">
    <button type="button" disabled={pending} className="text-xs text-neutral-300 underline" onClick={async () => {
      const controller = new AbortController();
      active.current = controller;
      setPending(true);
      setError(false);
      try {
        const response = await fetch("/api/audio/speech", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }), signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const blob = await response.blob();
        if (!controller.signal.aborted) setUrl(URL.createObjectURL(blob));
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    }}>{pending ? "Preparing voice…" : "Listen · AI voice"}</button>
    {error && <span role="status" className="ml-2 text-xs text-red-300">Playback unavailable.</span>}
  </div>;
}
