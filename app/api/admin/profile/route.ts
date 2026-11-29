import { parseProfile, readProfile, writeProfile } from "@/lib/companion-profile";
import { requireOwner } from "@/lib/owner-auth";

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  try {
    return Response.json(await readProfile(), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Could not load Erika’s profile." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const profile = parseProfile(await request.json().catch(() => null));
  if (!profile) return Response.json({ error: "Enter a short description in each field." }, { status: 400 });
  try {
    await writeProfile(profile);
    return Response.json(profile);
  } catch {
    return Response.json({ error: "Could not save Erika’s profile." }, { status: 503 });
  }
}
