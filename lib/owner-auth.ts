import {fixturePreviewReady,fixtureUnitTest} from "./fixture-preview.ts";
function sessionPassword() {
  if (fixtureUnitTest()) return process.env.ERIKA_OWNER_PASSWORD;
  return fixturePreviewReady() ? process.env.ERIKA_FIXTURE_PASSWORD : undefined;
}

const sessionCookie = "__Host-erika-owner";
const sessionSeconds = 12 * 60 * 60;

function matching(left: string, right: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(left), digest(right));
}

const daySeconds = 86400;
const idleSeconds = 14 * daySeconds;
const absoluteSeconds = 90 * daySeconds;

function sign(value:string,password:string) {
  return createHmac("sha256",password).update("erika-owner-session:"+value).digest("base64url");
}

function ownerCookie(value:string,maxAge:number) {
  return sessionCookie+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+maxAge;
}

function persistentSession(password:string,issued:number,now:number) {
  const maxAge=Math.min(idleSeconds,issued+absoluteSeconds-now);
  const value=issued+"."+(now+maxAge);
  return ownerCookie(value+"."+sign(value,password),maxAge);
}

export function createOwnerSession(username:string,input:string) {
  const password=sessionPassword();
  if (!password || password.length<32 || username!=="erika" || !matching(input,password)) return;
  const now=Math.floor(Date.now()/1000);
  if (process.env.VERCEL_ENV==="preview") return persistentSession(password,now,now);
  const expires=String(now+sessionSeconds);
  return ownerCookie(expires+"."+sign(expires,password),sessionSeconds);
}

function validSession(request:Request,password:string) {
  const cookie=request.headers.get("cookie")?.split(/;\s*/).find(value=>value.startsWith(sessionCookie+"="));
  const token=cookie?.slice(sessionCookie.length+1);
  const match=token?.match(/^(?:(\d{10})\.)?(\d{10})\.([A-Za-z0-9_-]{43})$/);
  if (!match) return;
  const [,issued,expires,signature]=match;
  const now=Math.floor(Date.now()/1000);
  const deadline=Number(expires);
  if (deadline<=now || (issued && (process.env.VERCEL_ENV!=="preview" || Number(issued)>now ||
      deadline>Number(issued)+absoluteSeconds))) return;
  if (!matching(signature,sign(issued ? issued+"."+expires : expires,password))) return;
  return {issued:issued ? Number(issued) : undefined,deadline,now};
}

export function renewOwnerSession(request:Request) {
  const password=sessionPassword();
  if (process.env.VERCEL_ENV!=="preview" || !password || password.length<32 ||
      !["GET","HEAD"].includes(request.method) ||
      ["cross-site","same-site"].includes(request.headers.get("sec-fetch-site") ?? "")) return;
  if (!["document","empty",null].includes(request.headers.get("sec-fetch-dest"))) return;
  const session=validSession(request,password);
  if (!session || session.deadline-session.now>7*daySeconds ||
      (session.issued && session.deadline===session.issued+absoluteSeconds)) return;
  return persistentSession(password,session.issued ?? session.now,session.now);
}

export function expireOwnerSession() {
  return ownerCookie("",0);
}

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function requireOwner(request: Request): Response | undefined {
  const password = sessionPassword();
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
