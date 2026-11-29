import { recentLife } from "@/lib/life-engine";
import { requireOwner } from "@/lib/owner-auth";

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;

  try {
    const events = (await recentLife()).slice().sort((a, b) => b.day.localeCompare(a.day));
    return Response.json({ events }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Could not load Erika’s activity." }, { status: 503 });
  }
}
