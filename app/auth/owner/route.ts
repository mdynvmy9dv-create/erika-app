import {ownerDestination} from "@/lib/owner-destination";
import { createOwnerSession } from "@/lib/owner-auth";

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const sameOrigin = origin === "https://" + host || (url.protocol === "http:" && origin === url.origin);
  if (!sameOrigin) return new Response(null, { status: 403 });

  const form = await request.formData().catch(() => null);
  const username = form?.get("username");
  const password = form?.get("password");
  const cookie = typeof username === "string" && typeof password === "string"
    ? createOwnerSession(username.trim().toLowerCase(), password)
    : undefined;
  const next = ownerDestination(form?.get("next"));
  return new Response(null, { status: 303, headers: {
    Location: cookie ? next : "/sign-in?error=1"+"&next="+encodeURIComponent(next),
    "Cache-Control": "no-store",
    ...(cookie ? { "Set-Cookie": cookie } : {}),
  } });
}
