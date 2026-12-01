import {miaPortraitName} from "./lib/appearance-gallery";
import {ownerDestination} from "./lib/owner-destination";
import { NextResponse } from "next/server";
import { requireOwner, renewOwnerSession } from "./lib/owner-auth";

export function proxy(request: Request) {
  const path = new URL(request.url).pathname;
  if (path.startsWith("/app/api/") || (path.startsWith("/api/") &&
      !/^\/api\/(?:messages|chat|threads|inbox|history|photos\/fixture-phase\.png|fixture-turns)$/.test(path))) {
    return new Response(null, {status: 404});
  }
  const denied = requireOwner(request);
  if (denied) {
    if (process.env.VERCEL_ENV === "preview" && denied.status === 401 &&
        request.headers.get("sec-fetch-dest") === "document" && miaPortraitName(path.replace(/^\/api\/photos\//,""))) {
      const redirect = NextResponse.redirect(new URL("/admin/studio",request.url),303);
      redirect.headers.set("Cache-Control","private, no-store");
      return redirect;
    }
    if (process.env.VERCEL_ENV === "preview" && denied.status === 401 && !path.startsWith("/api/") && !path.startsWith("/app/api/")) {
      const signIn = new URL("/sign-in", request.url);
      signIn.searchParams.set("next",ownerDestination(path+new URL(request.url).search));
      const redirect = NextResponse.redirect(signIn, 303);
      redirect.headers.set("Cache-Control", "no-store");
      return redirect;
    }
    return denied;
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  const renewal=renewOwnerSession(request);
  if (renewal) response.headers.set("Set-Cookie",renewal);
  return response;
}

export const config = {
  matcher: ["/", "/home-preview", "/camera", "/weather", "/rooms", "/calendar", "/admin/:path*", "/photos", "/history", "/threads", "/calls", "/settings", "/contacts", "/api/:path*", "/app/api/:path*"],
};
