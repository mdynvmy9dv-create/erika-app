"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {fictionalCharacters} from "@/lib/fictional-economy-model";

const endpoint="/api/admin/career";
const weekday=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const title=(value:string)=>value.charAt(0).toUpperCase()+value.slice(1);
type Profile={character_id:string;job_title:string;workplace:string;hourly_cents:number;extra_bps:number;payday:number};
type Data={
  profiles:Profile[];
  shifts:{id:string;character_id:string;job_title:string;starts_at:string;ends_at:string;state:string;earned_cents:number}[];
  events:{id:string;character_id:string;headline:string;occurred_at:string;mentioned_at:string|null}[];
};
const signedCents=(value:FormDataEntryValue|null)=>{
  const text=String(value ?? "");
  return /^-?[0-9]+(?:\.[0-9]{1,2})?$/.test(text) ? Math.round(Number(text)*100) : null;
};
const iso=(value:FormDataEntryValue|null)=>{
  const date=new Date(String(value ?? ""));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});

export default function CareerDirector() {
  const [data,setData]=useState<Data>();
  const [person,setPerson]=useState("erika");
  const [action,setAction]=useState("schedule");
  const [outcome,setOutcome]=useState("completed");
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const pending=useRef<{key:string;id:string}|null>(null);
  const profile=data?.profiles.find(row=>row.character_id===person);
  const shifts=data?.shifts.filter(row=>row.character_id===person) ?? [];
  const profileAction=action==="promotion"||action==="role";
  async function refresh(signal?:AbortSignal) {
    const response=await fetch(endpoint,{cache:"no-store",signal});
    if(!response.ok) throw Error("Career records could not load.");
    setData(await response.json());
  }
  useEffect(()=>{
    const abort=new AbortController();
    void refresh(abort.signal).catch(()=>{if(!abort.signal.aborted)setStatus("Career records could not load.");});
    return ()=>abort.abort();
  },[]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||!data)return;
    const form=new FormData(event.currentTarget);
    const details=action==="schedule" ? {starts:iso(form.get("starts")),ends:iso(form.get("ends"))} :
      action==="outcome" ? {outcome,minutes:outcome==="completed" ? Number(form.get("minutes")) : null} :
      {changes:profileAction ? {job_title:form.get("job"),workplace:form.get("workplace"),hourly_cents:signedCents(form.get("rate")),
        extra_bps:signedCents(form.get("extra")),payday:Number(form.get("payday"))} : {delta_cents:signedCents(form.get("amount"))}};
    const payload={person,action,confirmed:form.get("confirm")==="on",...details};
    const key=JSON.stringify(payload);
    if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
    const id=action==="outcome" ? form.get("shift") : pending.current.id;
    setBusy(true);
    setStatus("");
    try {
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,id})});
      const result=await response.json();
      if(!response.ok){setStatus(result.error ?? "Career update could not be saved.");return;}
      pending.current=null;
      setStatus(result.result==="already_recorded" ? "Already recorded." : "Saved.");
      await refresh().catch(()=>setStatus("Saved. Reload to see the updated records."));
    } catch {setStatus("Connection interrupted. Retry the same action.");}
    finally {setBusy(false);}
  }

  return <div className="space-y-3">
    <form className="ios-group user-form grid gap-3" onSubmit={submit}>
      <div className="grid gap-3 grid-cols-2">
        <label>Character<select value={person} onChange={event=>setPerson(event.target.value)}>
          {fictionalCharacters.map(value=><option key={value} value={value}>{title(value)}</option>)}
        </select></label>
        <label>Action<select value={action} onChange={event=>setAction(event.target.value)}>
          <option value="schedule">Schedule shift</option><option value="outcome">Record shift outcome</option>
          <option value="promotion">Promotion</option><option value="role">Role or pay change</option>
          <option value="bonus">Bonus</option><option value="adjustment">Pay adjustment</option>
        </select></label>
      </div>
      {profile && <p>{profile.job_title} · {profile.workplace} · {money.format(profile.hourly_cents/100)}/hr · {weekday[profile.payday-1]} payday</p>}
      <fieldset key={person+action+JSON.stringify(profile)} className="grid gap-3">
        {action==="schedule" && <>
          <label>Starts (device time)<input type="datetime-local" name="starts" required/></label>
          <label>Ends (device time)<input type="datetime-local" name="ends" required/></label>
        </>}
        {action==="outcome" && <>
          <label>Shift<select name="shift" required><option value="">Choose a scheduled shift</option>
            {shifts.filter(row=>row.state==="scheduled").map(row=><option key={row.id} value={row.id}>
              {row.job_title} · {new Date(row.starts_at).toLocaleString()}</option>)}
          </select></label>
          <label>Result<select value={outcome} onChange={event=>setOutcome(event.target.value)}>
            <option value="completed">Completed</option><option value="canceled">Canceled</option><option value="missed">Missed</option>
          </select></label>
          {outcome==="completed" && <label>Verified minutes worked<input name="minutes" type="number" required min={1} max={960}/></label>}
        </>}
        {profileAction && <>
          <label>Role<input name="job" required maxLength={64} defaultValue={profile?.job_title}/></label>
          <label>Workplace<input name="workplace" required maxLength={64} defaultValue={profile?.workplace}/></label>
          <label>Hourly rate ($)<input name="rate" required inputMode="decimal" defaultValue={(Number(profile?.hourly_cents)/100).toFixed(2)}/></label>
          <label>Tip or commission percentage (0–30)<input name="extra" required inputMode="decimal" defaultValue={(Number(profile?.extra_bps)/100).toFixed(2)}/></label>
          <label>Weekly payday<select name="payday" defaultValue={profile?.payday ?? 5}>
            {weekday.map((day,i)=><option value={i+1} key={day}>{day}</option>)}
          </select></label>
        </>}
        {["bonus","adjustment"].includes(action) && <label>Amount ($){action==="adjustment" && " · Use a minus sign for a reduction"}<input name="amount" required maxLength={9}/></label>}
        <label><input type="checkbox" name="confirm" required/> {action==="outcome" ? "I confirm this fictional shift outcome." : "Confirm this fictional update."}</label>
      </fieldset>
      <button className="glass-primary" disabled={busy||!data}>Save</button>
      {status && <p role="status">{status}</p>}
    </form>
    <section className="ios-group space-y-2"><h2 className="font-semibold">Recent shifts</h2>
      {shifts.slice(0,10).map(row=><p key={row.id}>{row.job_title} · {new Date(row.starts_at).toLocaleString()} · {title(row.state)}
        {row.state==="completed" && " · "+money.format(row.earned_cents/100)}</p>)}
    </section>
    <section className="ios-group space-y-2"><h2 className="font-semibold">Life Events</h2>
      {data?.events.filter(event=>event.character_id===person).map(event=><p key={event.id}>{event.headline} · {new Date(event.occurred_at).toLocaleDateString()}
        {event.mentioned_at ? " · Shared in chat" : " · Unmentioned"}</p>)}
    </section>
  </div>;
}
