import {appendWorld,ownerWorld,worldContext,worldId} from "./shared-world-store.ts";
import {calendarConflicts,knownWorldEntries, type CalendarResponse,type WorldEntry,type WorldPerson} from "./shared-world.ts";
import {companionRpc,companionDb} from "./companion-storage.ts";
import {generateText} from "./model-router.ts";
import {readCharacterSnapshot} from "./character-scene.ts";
import {fictionalAffordability} from "./fictional-economy.ts";
import {portlandTime} from "./life-schedule.ts";

const dayMs=86_400_000;
const timeZone="America/Los_Angeles";
const clock = new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});

function localClock(timestamp:number) {
  const parts=Object.fromEntries(clock.formatToParts(timestamp).map(({type,value})=>[type,value]));
  return Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second);
}

function nextLocalDate(timestamp:string,step:number) {
  const original=Date.parse(timestamp);
  const target=localClock(original)+step*dayMs;
  let guess=original+step*dayMs;
  // Resolve the target wall clock across a Portland daylight-saving change.
  guess+=target-localClock(guess);
  const second=guess+target-localClock(guess);
  return new Date(localClock(second)===target ? second : Math.max(guess,second)).toISOString();
}

export function recurringOccurrence(record:WorldEntry,now:Date) {
  if (!record.repeat_interval || record.occurrence_of || record.state!=="confirmed" || !record.starts_at || !record.ends_at) return null;
  const step=record.repeat_interval==="daily" ? 1 : 7;
  let from=record.starts_at;
  let to=record.ends_at;
  const elapsed=Math.max(0,Math.floor((localClock(now.getTime())-localClock(Date.parse(to)))/(dayMs*step)));
  from=nextLocalDate(from,(elapsed+1)*step);
  to=nextLocalDate(to,(elapsed+1)*step);
  if (Date.parse(to)<now.getTime()) {
    from=nextLocalDate(from,step);
    to=nextLocalDate(to,step);
  }
  if (Date.parse(from)>now.getTime()+8*dayMs) return null;
  return {from,to};
}

type Invitee=Exclude<WorldPerson,"alex">;
type WillingnessInput={person:Invitee;title:string;detail:string;organizer:WorldPerson;
  starts_at:string;ends_at:string;affordability:"unknown"|"affordable"};
type InvitationDecision = {decision:"accept"|"decline"|"tentative_defer"} |
  {decision:"counter_propose";starts_at:string;ends_at:string};
type InvitationPolicy={
  willingness:(input:WillingnessInput,entry:WorldEntry)=>Promise<unknown>;
  affordability?:(person:Invitee,entry:WorldEntry)=>Promise<"unknown"|"affordable"|"unaffordable">;
};

function conflicts(records:WorldEntry[],entry:WorldEntry,person:Invitee) {
  return calendarConflicts(knownWorldEntries(records,[person]).map(row=>
    row.state==="current" ? {...row,state:"confirmed"} : row),
    {...entry,state:"confirmed",participants:[person]}).length>0;
}

function readDecision(raw:unknown):InvitationDecision|null {
  if (!raw || typeof raw!=="object" || !("decision" in raw)) return null;
  const {decision}=raw;
  if (decision==="accept" || decision==="decline" || decision==="tentative_defer") return {decision};
  if (decision==="counter_propose" && "starts_at" in raw && "ends_at" in raw &&
    typeof raw.starts_at==="string" && typeof raw.ends_at==="string" &&
    /^\d{4}-\d{2}-\d{2}T.*Z$/.test(raw.starts_at) && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(raw.ends_at) &&
    Date.parse(raw.ends_at)>Date.parse(raw.starts_at))
    return {decision,starts_at:raw.starts_at,ends_at:raw.ends_at};
  return null;
}

export async function invitationRevision(entry:WorldEntry,records:WorldEntry[],now:Date,policy?:InvitationPolicy):Promise<WorldEntry|null> {
  if (entry.kind!=="event" || entry.state!=="proposed" || !entry.organizer || !entry.starts_at || !entry.ends_at ||
      Date.parse(entry.starts_at)<=now.getTime() || Date.parse(entry.ends_at)<=Date.parse(entry.starts_at) ||
      !entry.participants.length) return null;
  const rsvps={...entry.rsvps};
  for (const person of entry.participants) {
    if (person==="alex" || rsvps[person] || !entry.audience.includes(person)) continue;
    if (conflicts(records,entry,person)) {
      rsvps[person]="declined";
      continue;
    }
    if (!policy) continue;
    const affordability=await policy.affordability?.(person,entry) ?? "unknown";
    if (affordability==="unaffordable") {
      rsvps[person]="declined";
      continue;
    }
    const choice=readDecision(await policy.willingness({person,title:entry.title,detail:entry.detail,
      organizer:entry.organizer,starts_at:entry.starts_at,ends_at:entry.ends_at,affordability},entry).catch(()=>null));
    if (!choice) continue;
    let response:CalendarResponse;
    if (choice.decision==="counter_propose") {
      response=Date.parse(choice.starts_at)>now.getTime() && !conflicts(records,{...entry,...choice},person)
        ? choice : "tentative_defer";
    } else {
      response=choice.decision==="accept" ? "accepted" : choice.decision==="decline" ? "declined" : "tentative_defer";
    }
    rsvps[person]=response;
  }
  const allAccepted=entry.participants.every(person=>entry.audience.includes(person) && rsvps[person]==="accepted");
  if (Object.keys(rsvps).length===Object.keys(entry.rsvps??{}).length && !allAccepted) return null;
  return {...entry,rsvps,state:allAccepted ? "confirmed":"proposed",source:"Fictional calendar RSVPs"};
}

async function judgeInvitation(input:WillingnessInput,entry:WorldEntry) {
  const [snapshot,known]=await Promise.all([readCharacterSnapshot(input.person),worldContext([input.person])]);
  const raw=await generateText("background",[
    {role:"system",content:"You are deciding how one fictional character responds to an invitation. Available does not mean interested. Consider current energy, commitments, personal tastes and relationship with the organizer. Unknown affordability is not evidence of ability to pay. Do not act for anyone else or claim attendance. Return JSON with decision accept, decline, tentative_defer, or counter_propose with starts_at and ends_at in UTC ISO format."},
    {role:"user",content:JSON.stringify({invitation:input,activity:snapshot.activity,energy:snapshot.energy,known:known.filter(row=>["relationship","goal","commitment"].includes(row.kind)).slice(0,3),
      characterContext:input.person==="erika" ? "Coffee-shop worker, enjoys fitness and outdoors, reserved and close to Mia and Bella."
        : input.person==="bella" ? "Works in jewelry sales, adventurous and sociable, close to Erika and roommates with Mia."
        : "College student and part-time worker, sociable, close to Erika and roommates with Bella."})},
  ],140,10000,undefined,"calendar:"+entry.id+":"+entry.revision+":"+input.person,true);
  return JSON.parse(raw);
}

const format = new Intl.DateTimeFormat("en-US",{timeZone,dateStyle:"medium",timeStyle:"short"});
type WorldOps = {
  append:(entry:WorldEntry)=>Promise<WorldEntry[]>;
  publish:(event:WorldEntry,body:string)=>Promise<boolean>;
  invitationPolicy?:InvitationPolicy;
};

export async function advanceWorldRecords(records:WorldEntry[],now:Date,ops:WorldOps,notify:boolean) {
  const {hour}=portlandTime(now);
  if (hour<9 || hour>=20) return;
  for (const record of records.slice(0,100)) {
    if (record.kind==="event" && record.state==="completed") {
      const knownParticipants=record.participants.filter(person=>person!=="alex" && record.audience.includes(person) && record.rsvps?.[person]==="accepted");
      if (knownParticipants.length>=2) {
        await ops.append({id:await worldId("shared-experience:"+record.id),revision:0,kind:"experience",
          title:record.title,detail:"The calendar records this plan as completed. No individual attendance is inferred.",
          audience:knownParticipants,participants:knownParticipants,state:"completed",starts_at:record.starts_at,
          ends_at:record.ends_at,source:"Completed calendar record "+record.id});
      }
    }
    const next=await invitationRevision(record,records,now,ops.invitationPolicy);
    if (next) await ops.append(next);
    const occurrence=recurringOccurrence(record,now);
    if (occurrence) {
      await ops.append({...record,id:await worldId("repeat:"+record.id+":"+occurrence.from),revision:0,repeat_interval:null,
        occurrence_of:record.id,photo_paths:[],starts_at:occurrence.from,ends_at:occurrence.to,source:"Recurring occurrence of "+record.id});
    }
    if (!notify || !record.audience.includes("alex") || !record.starts_at || !record.organizer || record.organizer==="alex" || !record.audience.includes(record.organizer) ||
        record.state!=="confirmed") continue;
    const remaining=Date.parse(record.starts_at)-now.getTime();
    if (record.kind==="commitment" && record.action==="send_follow_up" && remaining<=0 && remaining>=-dayMs) {
      const posted=await ops.publish(record,`Following up as promised about ${record.title}.`);
      if (posted) await ops.append({...record,state:"completed",source:"Fictional follow-up delivered"});
    } else if (record.kind==="commitment" && record.action==="send_follow_up" && remaining < -dayMs) {
      await ops.append({...record,state:"missed",source:"Fictional commitment overdue"});
    } else if (remaining>0 && remaining<=dayMs && (record.kind==="event" || record.kind==="commitment")) {
      await ops.publish(record,`A reminder about ${record.title} on ${format.format(new Date(record.starts_at))} Portland time.`);
    }
  }
}

async function publishWorldMessage(entry:WorldEntry,body:string) {
  const organizer=entry.organizer;
  const actionKey=(body.startsWith("Following up") ? "followup:" : "reminder:")+entry.id+":"+entry.starts_at;
  // The owner thread is selected by the organizer. Only owner-visible
  // records ever reach this path.
  if (organizer==="erika") {
    await companionRpc("erika_append_message",{body,media:null,sent_at:new Date().toISOString(),import_key:"world:"+actionKey,message_role:"assistant",origin:"life"});
    return true;
  }
  if (organizer==="bella" || organizer==="mia") {
    const id=await worldId("world-outreach:"+actionKey);
    await companionDb("erika_social_turns?on_conflict=id",{method:"POST",
      headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({id,thread:organizer,speaker:organizer==="bella" ? "Bella":"Mia",
        message:"Scheduled calendar update",reply:body,status:"done",initiated_by_character:true})});
    return true;
  }
  return false;
}

export async function advanceWorldCalendar(now = new Date()) {
  const {day,hour}=portlandTime(now);
  if(hour<9 || hour>=20) return;
  const [records,[settings]]=await Promise.all([ownerWorld(),companionDb<{proactive:boolean}[]>("erika_delivery_settings?id=eq.1&select=proactive")]);
  await advanceWorldRecords(records,now,{append:entry=>appendWorld(entry,"calendar"),publish:publishWorldMessage,invitationPolicy:{willingness:judgeInvitation,affordability:fictionalAffordability}},!!settings?.proactive);
  // At most one independently proposed plan on the eligible weekday.
  if (new Date(day+"T12:00:00Z").getUTCDay()!==2 || hour<15) return;
  const start=nextLocalDate(now.toISOString(),3);
  const end=new Date(Date.parse(start)+60*60_000).toISOString();
  const candidate:WorldEntry={id:await worldId("shared-coffee:"+day),revision:0,kind:"event",title:"Coffee after class",
    detail:"Mia suggests catching up with Bella over coffee. They can work out the café together.",state:"proposed",
    audience:["bella","mia"],participants:["bella","mia"],organizer:"mia",rsvps:{mia:"accepted"},
    starts_at:start,ends_at:end,source:"Mia’s fictional weekly planning"};
  if (calendarConflicts(knownWorldEntries(records,["mia"]),{...candidate,state:"confirmed"}).length) return;
  await appendWorld(candidate,"calendar");
}
