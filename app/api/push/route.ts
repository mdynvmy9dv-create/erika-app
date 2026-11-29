import {requireOwner} from "@/lib/owner-auth";
import {companionDb, companionRpc} from "@/lib/companion-storage";
import {validPushEndpoint} from "@/lib/push-endpoint";

export async function GET(request: Request) {
  const denied=requireOwner(request);
  if(denied) return denied;
  try {
    const secrets=await companionRpc<Record<string,string>>("erika_delivery_secrets",{});
    if(!secrets.erika_push_public) return Response.json({error:"Push setup is pending."},{status:503});
    return Response.json({publicKey:secrets.erika_push_public},{headers:{"Cache-Control":"private, no-store"}});
  } catch {return Response.json({error:"Push setup is unavailable."},{status:503});}
}
export async function POST(request: Request) {
  const denied=requireOwner(request);
  if(denied) return denied;
  const sub=await request.json().catch(()=>null);
  if(!validPushEndpoint(sub?.endpoint) || !/^[A-Za-z0-9_-]{87}$/.test(sub?.keys?.p256dh ?? "") ||
      !/^[A-Za-z0-9_-]{22}$/.test(sub?.keys?.auth ?? "")) {
    return Response.json({error:"This browser’s push subscription is unsupported."},{status:400});
  }
  try {
    await companionDb("erika_push_devices?on_conflict=endpoint",{
      method:"POST",headers:{Prefer:"resolution=merge-duplicates"},body:JSON.stringify({endpoint:sub.endpoint,subscription:sub}),
    });
    return Response.json({saved:true});
  } catch {return Response.json({error:"Could not register this device."},{status:503});}
}
export async function DELETE(request: Request) {
  const denied=requireOwner(request);
  if(denied) return denied;
  const body=await request.json().catch(()=>null);
  if(!validPushEndpoint(body?.endpoint)) return Response.json({error:"Invalid device."},{status:400});
  try {
    await companionDb("erika_push_devices?endpoint=eq."+encodeURIComponent(body.endpoint),{method:"DELETE"});
    return Response.json({removed:true});
  } catch {return Response.json({error:"Could not remove this device."},{status:503});}
}
