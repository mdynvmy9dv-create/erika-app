import {requireOwner} from "@/lib/owner-auth";
import {companionDb,companionRpc} from "@/lib/companion-storage";
import {fictionalCharacters} from "@/lib/fictional-economy-model";

const headers={"Cache-Control":"private, no-store"};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const guard=(request:Request)=>requireOwner(request) ??
  (process.env.VERCEL_ENV==="preview" && process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co"
    ? undefined : new Response(null,{status:404,headers}));

export async function GET(request:Request) {
  const denied=guard(request);if(denied)return denied;
  try {
    const [profiles,shifts,events]=await Promise.all([
      companionDb("erika_pay_profiles?select=*&order=character_id"),
      companionDb("erika_work_shifts?select=id,character_id,job_title,starts_at,ends_at,state,earned_cents&order=starts_at.desc&limit=60"),
      companionDb("erika_career_events?select=id,character_id,headline,occurred_at,mentioned_at&order=occurred_at.desc&limit=30"),
    ]);
    return json({profiles,shifts,events});
  } catch {return json({error:"Work and career records could not load."},503);}
}

const whole=(value:unknown,min:number,max:number)=>Number.isSafeInteger(value) && Number(value)>=min && Number(value)<=max;
const time=(value:unknown)=>typeof value==="string" && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(value) && Number.isFinite(Date.parse(value));
const label=(value:unknown)=>typeof value==="string" && /^[\p{L}\p{N} &/.,()-]{1,64}$/u.test(value.trim());

export async function POST(request:Request) {
  const denied=guard(request);if(denied)return denied;
  const {id,action,person,starts,ends,outcome,minutes,changes,confirmed}=await request.json().catch(()=>({})) ?? {};
  if(typeof id!=="string" || !uuid.test(id) || confirmed!==true) return json({error:"Confirm a valid record."},400);
  try {
    let result;
    if(action==="schedule" && fictionalCharacters.includes(person) && time(starts) && time(ends)) {
      result=await companionRpc<string>("erika_schedule_work_shift",{shift_id:id,person,start_at:starts,end_at:ends});
    } else if(action==="outcome" && (outcome==="completed" ? whole(minutes,1,960) : ["canceled","missed"].includes(outcome)&&minutes==null)) {
      result=await companionRpc<string>("erika_record_shift_outcome",{shift_id:id,outcome,minutes:minutes ?? null});
    } else if(fictionalCharacters.includes(person) && changes && (
      (["promotion","role"].includes(action) && label(changes.job_title) && label(changes.workplace) &&
        whole(changes.hourly_cents,0,50000) && whole(changes.extra_bps,0,3000) && whole(changes.payday,1,7)) ||
      (["bonus","adjustment"].includes(action) && whole(changes.delta_cents,action==="bonus" ? 1 : -100000,100000) && changes.delta_cents!==0)
    )) {
      result=await companionRpc<string>("erika_record_career_event",{event_id:id,person,action,changes});
    } else return json({error:"Check the selected action and its details."},400);
    if(["saved","already_recorded"].includes(result)) return json({result});
    const reason:Record<string,string>={not_ended:"Wait until the shift has ended to record this outcome.",overlap:"This character already has a shift in that time.",
      conflict:"This record was already changed.",invalid:"Check the dates, hours, rate, or account balance.",unchanged:"The profile already has these settings."};
    return json({error:reason[result] ?? "The change could not be saved."},409);
  } catch {return json({error:"Career update unavailable. Retry the same action."},503);}
}
