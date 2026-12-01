import {requireOwner} from "@/lib/owner-auth";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {fictionalCategories,fictionalCharacters} from "@/lib/fictional-economy-model";

const headers={"Cache-Control":"private, no-store"};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
function guard(request:Request) {
  return requireOwner(request) ?? (process.env.VERCEL_ENV!=="preview" ||
    process.env.SUPABASE_URL?.replace(/\/$/,"")!=="https://mvkpgxqpcwsrdiqywohk.supabase.co" ?
    new Response(null,{status:404,headers}) : undefined);
}

export async function GET(request:Request) {
  const denied=guard(request);
  if (denied) return denied;
  try {
    const [accounts,entries,quotes,world,rooms,pay]=await Promise.all([
      companionDb("erika_fictional_accounts?select=character_id,balance_cents,monthly_limit_cents&order=character_id"),
      companionDb("erika_fictional_transactions?select=entry_id,character_id,kind,delta_cents,source_type,source_id,category,evidence_room_id,posted_at,pay_date&order=posted_at.desc&limit=50"),
      companionDb("erika_fictional_costs?select=source_type,source_id,character_id,amount_cents,category&order=updated_at.desc&limit=50"),
      companionDb("erika_world_current?kind=in.(event,activity)&state=not.in.(canceled,missed)&select=id,title,state,participants,audience&order=recorded_at.desc&limit=30"),
      companionDb("erika_room_sessions?select=id,activity,participants,ended_at&order=started_at.desc&limit=30"),
      companionRpc("erika_pay_overview",{}),
    ]);
    return json({accounts,entries,quotes,world,rooms,pay});
  } catch {
    return json({error:"Fictional finances could not load."},503);
  }
}

const outcomes:Record<string,string> = {
  invalid:"Check the character and amount.",
  unverified:"This character needs a recorded, completed Room before this expense can post.",
  settled:"An expense for this character and Room is already recorded.",
  estimate_changed:"Save or refresh the matching estimate before posting.",
  unaffordable:"The character’s fictional balance or monthly limit is too low.",
  conflict:"The request ID belongs to a different transaction.",
};

export async function POST(request:Request) {
  const denied=guard(request);
  if (denied) return denied;
  const input=await request.json().catch(()=>null);
  const {action,person,cents,origin,source,category,attempt,confirmed}=input ?? {};
  const linked=action==="estimate" || action==="expense";
  if (!["estimate","expense","allowance"].includes(action) || !fictionalCharacters.includes(person) ||
      !Number.isSafeInteger(cents) || cents<(action==="estimate" ? 0 : 1) || cents>10_000_000 ||
      (linked && (!["world","room"].includes(origin) || typeof source!=="string" || !uuid.test(source))) ||
      (linked && !fictionalCategories.includes(category)) ||
      (action!=="estimate" && (confirmed!==true || typeof attempt!=="string" || !uuid.test(attempt)))) {
    return json({error:"Check the amount, source and confirmation."},400);
  }
  try {
    const result=action==="estimate" ?
      await companionRpc<string>("erika_set_fictional_cost",{person,origin,source_key:source,cents,purpose:category}) :
      await companionRpc<string>("erika_post_fictional_entry",{attempt,person,entry_kind:action,cents,
        origin:linked ? origin : null,source_key:linked ? source : null,purpose:linked ? category : null});
    if (["saved","posted","already_posted"].includes(result)) return json({result});
    return json({error:outcomes[result] ?? "Fictional entry could not be recorded."},409);
  } catch {
    return json({error:"Fictional entry could not be recorded. Retry the same request."},503);
  }
}
