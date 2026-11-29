import { requireOwner } from "@/lib/owner-auth";
import { companionDb } from "@/lib/companion-storage";
import {lifeWindow} from "@/lib/life-schedule";

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  try {
    const period = lifeWindow(new Date()).day.slice(0,7) + "-01";
    const [[settings], reservations] = await Promise.all([
      companionDb<unknown[]>("erika_delivery_settings?id=eq.1&select=proactive,photos,monthly_budget_cents,photo_reservation_cents"),
      companionDb<{cents:number}[]>("erika_usage_reservations?month=eq."+period+"&select=cents"),
    ]);
    return Response.json({settings,reservedCents:reservations.reduce((sum,row)=>sum+row.cents,0)}, {headers:{"Cache-Control":"private, no-store"}});
  } catch { return Response.json({error:"Could not load delivery settings."},{status:503}); }
}
export async function PUT(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  const value = await request.json().catch(()=>null);
  if (!value || typeof value.proactive!=="boolean" || typeof value.photos!=="boolean" ||
      !Number.isInteger(value.monthly_budget_cents) || value.monthly_budget_cents<0 || value.monthly_budget_cents>5000 ||
      !Number.isInteger(value.photo_reservation_cents) || value.photo_reservation_cents<1 || value.photo_reservation_cents>500) {
    return Response.json({error:"Check the monthly limit and photo allowance."},{status:400});
  }
  const {proactive,photos,monthly_budget_cents,photo_reservation_cents}=value;
  try {
    await companionDb("erika_delivery_settings?id=eq.1",{method:"PATCH",body:JSON.stringify({proactive,photos,monthly_budget_cents,photo_reservation_cents})});
    return Response.json({saved:true});
  } catch { return Response.json({error:"Could not save delivery settings."},{status:503}); }
}
