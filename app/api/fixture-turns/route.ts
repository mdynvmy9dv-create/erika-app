import {requireOwner} from "@/lib/owner-auth";
import {companionDb, companionRpc} from "@/lib/companion-storage";
import {resolveDirectReply} from "@/lib/direct-reply-worker";
import {drainSocialReplies} from "@/lib/social-reply-worker";
import {appendWorld, worldId} from "@/lib/shared-world-store";
import type {WorldEntry} from "@/lib/shared-world";

export const maxDuration = 60;
const headers = {"Cache-Control": "private, no-store"};
const respond = (value: unknown, status = 200) => Response.json(value, {status, headers});

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  try {
    const revisions = await companionDb<{thread: string}[]>("erika_conversation_revisions?select=thread");
    if (revisions.length === 5) return respond({namespace: "erika_phase_fixture", ready: true});
  } catch { /* Fixture access fails closed while its schema or gateway is unavailable. */ }
  return respond({namespace: "erika_phase_fixture", ready: false}, 503);
}

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const {action} = await request.json().catch(() => ({})) ?? {};
  const now = new Date();
  switch (action) {
    case "drain":
      return respond({direct: await resolveDirectReply(), social: await drainSocialReplies(now)});
    case "unavailable":
    case "available": {
      const id = await worldId("phase-fixture-phone-unavailable");
      const [previous] = await companionDb<{revision: number}[]>(
        "erika_world_current?id=eq." + id + "&select=revision&limit=1"
      );
      const entry:WorldEntry = {
        id, revision: previous?.revision ?? 0, kind: "activity", title: "Phone unavailable",
        detail: "Synthetic verification window", state: action === "available" ? "canceled" : "current",
        audience: ["erika"], participants: ["erika"], source: "Phase verification fixture",
        starts_at: new Date(now.getTime() - 1000).toISOString(),
        ends_at: new Date(now.getTime() + 25000).toISOString(),
      };
      await appendWorld(entry);
      return respond({endsAt: entry.ends_at});
    }
    case "seed-photo":
      await companionRpc("erika_append_message", {
        body: "Fixture photo for viewer verification", media: "/api/photos/fixture-phase.png",
        sent_at: now.toISOString(), import_key: "phase-fixture-photo", message_role: "assistant", origin: "life",
      });
      return respond({seeded: true});
    default:
      return respond({error: "Unknown fixture action"}, 400);
  }
}
