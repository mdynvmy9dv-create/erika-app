import { requireOwner } from "@/lib/owner-auth";

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 1000) return Response.json({ error: "Choose a shorter reply." }, { status: 400 });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ error: "Voice provider unavailable." }, { status: 503 });
  try {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      redirect: "error", signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: "marin", input: text, response_format: "mp3" }),
    });
    if (!response.ok || !response.body) throw Error("Speech failed");
    return new Response(response.body, { headers: {
      "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return Response.json({ error: "Couldn’t play this reply." }, { status: 502 });
  }
}
