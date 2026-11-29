import {companionDb} from "@/lib/companion-storage";
import {portlandTime} from "@/lib/life-schedule";
import {providerOptions,selections} from "@/lib/model-router";
import {requireOwner} from "@/lib/owner-auth";

export async function GET(request:Request) {
  const denied=requireOwner(request);
  if (denied) return denied;
  try {
    const month=portlandTime(new Date()).day.slice(0,7)+"-01";
    const [routes,photos,text,budget,usage,devices]=await Promise.all([
      selections(),
      companionDb<{id:string;thread:string;status:string;failure_code:string|null;created_at:string}[]>(
        "erika_requested_photos?status=neq.done&select=id,thread,status,failure_code,created_at&order=created_at.desc&limit=12"),
      companionDb<{thread:string;status:string;created_at:string;reply_due_at:string|null}[]>(
        "erika_social_turns?status=in.(pending,failed)&reply_due_at=not.is.null&select=thread,status,created_at,reply_due_at&order=created_at.desc&limit=12"),
      companionDb<{monthly_budget_cents:number}[]>("erika_delivery_settings?id=eq.1&select=monthly_budget_cents"),
      companionDb<{cents:number;event_key:string;reserved_ticks:number|null;billed_ticks:number|null}[]>("erika_usage_reservations?month=eq."+month+"&select=event_key,cents,reserved_ticks,billed_ticks&limit=5000"),
      companionDb<unknown[]>("erika_push_devices?select=endpoint&limit=1").catch(()=>null),
    ]);
    const charged=(item:typeof usage[number])=>(item.billed_ticks ?? item.reserved_ticks ?? item.cents*100_000_000)/100_000_000;
    const reserved=usage.reduce((sum,item)=>sum+charged(item),0);
    const billedText=usage.reduce((sum,item)=>sum+(item.billed_ticks ?? 0)/100_000_000,0);
    const reviewReserved=usage.filter(item=>item.event_key.startsWith("grok-review-")).reduce((sum,item)=>sum+charged(item),0);
    return Response.json({routes,photos,text,allowance:budget[0]?.monthly_budget_cents ?? null,reserved,reviewReserved,billedText,
      xaiConfigured:providerOptions().some(item=>item.id==="xai" && item.available),pushRegistered:devices===null ? null : devices.length>0},
      {headers:{"Cache-Control":"private, no-store"}});
  } catch {return Response.json({error:"Diagnostics unavailable."},{status:503});}
}
