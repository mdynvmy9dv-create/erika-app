import { requireOwner } from "@/lib/owner-auth";

const maxBytes = 2 * 1024 * 1024;
const extensions: Record<string, string> = { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg" };

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ error: "Voice provider unavailable." }, { status: 503 });
  const type = request.headers.get("content-type")?.split(";")[0] ?? "";
  const extension = Object.hasOwn(extensions, type) ? extensions[type] : undefined;
  if (!extension) return Response.json({ error: "Unsupported recording format." }, { status: 415 });
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return Response.json({ error: "Recording is too long." }, { status: 413 });
  }
  try {
    const data = await request.blob();
    if (!data.size || data.size > maxBytes) return Response.json({ error: "Recording is empty or too large." }, { status: 413 });
    const form = new FormData();
    form.set("file", new Blob([data], {type}), "utterance." + extension);
    form.set("model", process.env.ERIKA_TRANSCRIPTION_MODEL || "gpt-transcribe");
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: "Bearer " + key },
      body: form, redirect: "error", signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error("Transcription failed");
    const { text } = await response.json();
    return Response.json({ text: typeof text === "string" ? text.slice(0, 2000).trim() : "" }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json({ error: "Couldn’t transcribe that recording." }, { status: 502 });
  }
}
