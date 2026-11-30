import {expireOwnerSession,requireOwner} from "@/lib/owner-auth";

export function POST(request:Request) {
  if (process.env.VERCEL_ENV!=="preview") return new Response(null,{status:404});
  const denied=requireOwner(request);
  if (denied) return denied;
  return new Response(null,{status:303,headers:{
    Location:"/sign-in",
    "Cache-Control":"private, no-store",
    "Set-Cookie":expireOwnerSession(),
  }});
}
