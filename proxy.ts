import { NextResponse } from "next/server";
import { requireOwner } from "./lib/owner-auth";

export function proxy(request: Request) {
  if (new URL(request.url).pathname === "/api/life/tick") return NextResponse.next();
  const denied = requireOwner(request);
  if (denied) return denied;

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/", "/admin/:path*", "/api/:path*", "/app/api/:path*"],
};
