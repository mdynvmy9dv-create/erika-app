const sessionCookie = "__Host-erika-owner";
const sessionSeconds = 12 * 60 * 60;

function matching(left: string, right: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(left), digest(right));
}

function sign(expires: string, password: string) {
  return createHmac("sha256", password).update("erika-owner-session:" + expires).digest("base64url");
}

export function createOwnerSession(username: string, input: string) {
  const password = process.env.ERIKA_OWNER_PASSWORD;
  if (!password || password.length < 32 || username !== "erika" || !matching(input, password)) return;
  const expires = String(Math.floor(Date.now() / 1000) + sessionSeconds);
  return sessionCookie + "=" + expires + "." + sign(expires, password) +
    "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + sessionSeconds;
}

function validSession(request: Request, password: string) {
  const cookie = request.headers.get("cookie")?.split(/;\s*/).find(value => value.startsWith(sessionCookie + "="));
  const token = cookie?.slice(sessionCookie.length + 1);
  if (!token || !/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [expires, signature] = token.split(".");
  return Number(expires) > Date.now() / 1000 && matching(signature, sign(expires, password));
}

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function requireOwner(request: Request): Response | undefined {
  const password = process.env.ERIKA_OWNER_PASSWORD;
  const headers = { "Cache-Control": "private, no-store" };

  if (!password || password.length < 32) {
    return new Response("Private access is not configured", { status: 503, headers });
  }

  const authorization = request.headers.get("authorization") ?? "";
  const expected = "Basic " + Buffer.from(`erika:${password}`, "utf8").toString("base64");
  if (!validSession(request, password) && !matching(authorization, expected)) {
    return new Response("Sign in to Erika", {
      status: 401,
      headers: {
        ...headers,
        ...(process.env.VERCEL_ENV === "preview" ? {} : { "WWW-Authenticate": 'Basic realm="Erika", charset="UTF-8"' }),
      },
    });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const fetchSite = request.headers.get("sec-fetch-site");
    const url = new URL(request.url);
    const host = request.headers.get("host") ?? url.host;
    const allowedOrigin = `${url.protocol}//${host}`;
    if (
      (origin && origin !== allowedOrigin) ||
      (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")
    ) {
      return new Response("Forbidden", { status: 403, headers });
    }
  }
}
