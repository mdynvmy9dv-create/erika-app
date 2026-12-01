import {closeRecordedActivities} from "./activity-outcomes.ts";
import {directQueueEnabled} from "./direct-queue-policy.ts";
import {conversationRevision,optionalContext} from "./conversation-revision.ts";
import {companionRpc} from "./companion-storage.ts";
import {finishWorldLife,scheduledActivity,worldContext} from "./shared-world-store.ts";
import {characterAudience} from "./shared-world.ts";
import {establishRoutinePlaces} from "./visual-environments.ts";
import {readContinuity} from "./character-continuity.ts";
import {memoriesFromSharedExchange,recallCharacter} from "./character-memory.ts";
import {readCloset,recentOutfits} from "./wardrobe-store.ts";
import { occasions, type Wear } from "./wardrobe.ts";
import { readProfile } from "./companion-profile.ts";
import { sharedSocialHistory, socialAudience, socialCharacters } from "./social-context.ts";
import { socialRoutines } from "./social-routines.ts";
import process from "node:process";
import { lifeBudget, lifeWindow } from "./life-schedule.ts";
import { supabaseAuthHeaders, supabaseServerKey } from "./supabase-server.ts";
import { generateText, type Selection } from "./model-router.ts";

type Phase = "background" | "social" | "memory";
type Scene = { activity:string; mood:string; energy:string; nextPlan:string; outreach?:string; photoMoment?:string; busy?:boolean; occasion?: Wear["occasion"]; weather?:string; routines?: ReturnType<typeof socialRoutines> };
type Exchange = { audience?: typeof socialAudience; topic:string; turns:{speaker:string; text:string}[]; outcome:string };
type Memory = {
  fact: string | null;
  participants: string[];
  preference?: { subject: string; tendency: "likes" | "dislikes" | "curious"; evidence: string };
};
type EventData = Scene | Exchange | Memory;
export type LifeEvent = {day:string; created_at?:string; task:Phase; content:EventData};
const phases:Phase[] = ["background","social","memory"];
const canon = "Preserve established events and the supplied character profile. Never invent actions, attendance, dialogue or commitments for Alex. A schedule does not establish an experience. Keep ordinary days ordinary.";
const instructions:Record<Phase,string> = {
  background:'Continue a plan from the prior days when appropriate. Choose a plausible activity for today. Use past preferences as tentative context. Revisit an interest when it fits and occasionally try something new. Return JSON with string fields activity, mood, energy, nextPlan. These fields describe only fictional character state and proposals. Never invent Alex’s presence, actions, words, or commitments. Include occasion (casual, work, gym, swim, lounge, or evening) and weather (warm, cool, wet, or empty if weather is unknown). Set busy to true only for a genuinely occupied activity such as being in a meeting, yoga class, or on a hike. Add outreach when there is a natural reason for Erika to initiate a short text to Alex, such as sharing an experience, affection, or proposing a plan. Add photoMoment only for an occasional non-explicit, everyday moment that would be worth sharing.',
  social:'Write a short fictional conversation among Erika, Bella or Mia in their shared group thread, using only the shared history and public character facts in the context. Alex does not participate. A character can tell friends about an ordinary new experience from their own schedule. Never invent that they know private discussions. Include all three characters as speakers so each receives the exchange. Each person has independent interests and may agree or disagree. Return JSON with topic, turns (2 to 8 objects, each with speaker and text), and outcome. Carry open plans forward.',
  memory:'Using only the supplied events and chat excerpts, record one concrete new fact worth recalling. Treat plans as tentative. Do not repeat a fact already present in memory. If nothing new is worth recording, return JSON with fact set to null and participants set to an empty array. Otherwise return JSON with fact and participants (an array of names). If Erika’s own choice or reaction supports a new preference, include preference with subject, tendency (likes, dislikes, or curious), and evidence from the events. Leave it out when evidence is weak. A preference is provisional and does not supersede the character profile.',
};
function database(){
  const url=process.env.SUPABASE_URL, key=supabaseServerKey();
  if(!url || !key) throw Error("Life database unavailable");
  return {url:url.replace(/\/$/,"")+"/rest/v1",headers:{...supabaseAuthHeaders(key),"Content-Type":"application/json"}};
}
async function rows<T>(path:string):Promise<T[]>{
  const db=database();
  const response=await fetch(db.url+path,{headers:db.headers,cache:"no-store"});
  if(!response.ok) throw Error("Could not read companion context");
  return response.json();
}
export async function recentLife():Promise<LifeEvent[]> {
  const completed = "/erika_life_events?select=day,task,content,created_at&status=eq.done&order=day.desc,created_at.desc";
  const [activity, memories] = await Promise.all([
    rows<LifeEvent>(completed + "&task=neq.memory&limit=14"),
    rows<LifeEvent>(completed + "&task=eq.memory&limit=30"),
  ]);
  return [...activity.reverse(), ...memories.reverse().filter(event => "fact" in event.content && event.content.fact !== null)];
}
export function erikaLifeContext(events: LifeEvent[]): LifeEvent[] {
  return events.map(event => {
    if (!("activity" in event.content) || !event.content.routines) return event;
    const { routines: _privateRoutines, ...content } = event.content;
    return { ...event, content };
  });
}
export type LifeAttempt = { day: string; task: Phase; status: "running" | "done" | "failed"; attempts: number };
export async function recentLifeAttempts() {
  return rows<LifeAttempt>(
    "/erika_life_events?select=day,task,status,attempts&order=day.desc,created_at.desc&limit=9"
  );
}
function short(value:unknown):value is string {return typeof value==="string" && !!value.trim() && value.length<=1600;}
function parseEvent(phase:Phase,reply:string):EventData{
  const v=JSON.parse(reply.replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi,""));
  if(phase==="background" && [v.activity,v.mood,v.energy,v.nextPlan].every(short)) return {activity:v.activity,mood:v.mood,energy:v.energy,nextPlan:v.nextPlan,busy:v.busy===true, ...(occasions.includes(v.occasion) ? {occasion:v.occasion} : {}), ...(["warm","cool","wet"].includes(v.weather) ? {weather:v.weather} : {}), ...(short(v.outreach) ? {outreach:v.outreach.slice(0,350)} : {}), ...(short(v.photoMoment) ? {photoMoment:v.photoMoment.slice(0,240)} : {})};
  if(phase==="social" && short(v.topic) && short(v.outcome) && Array.isArray(v.turns) && v.turns.length>=2 && v.turns.length<=8 &&
    v.turns.every((t:{speaker:string;text:string})=>["Erika","Bella","Mia"].includes(t?.speaker)&&short(t?.text)) &&
    new Set(v.turns.map((t:{speaker:string})=>t.speaker)).size===3) return {audience:socialAudience,topic:v.topic,turns:v.turns.map((t:{speaker:string;text:string})=>({speaker:t.speaker,text:t.text})),outcome:v.outcome};
  if (phase === "memory" && (short(v.fact) || (v.fact === null && v.participants?.length === 0)) &&
    Array.isArray(v.participants) && v.participants.length <= 10 && v.participants.every(short)) {
    const memory: Memory = { fact: v.fact, participants: v.participants };
    const preference = v.preference;
    if (v.fact && typeof preference?.subject === "string" && preference.subject.trim() &&
        preference.subject.length <= 100 && typeof preference.evidence === "string" &&
        preference.evidence.trim() && preference.evidence.length <= 240 &&
        ["likes", "dislikes", "curious"].includes(preference.tendency)) {
      memory.preference = { subject: preference.subject, tendency: preference.tendency, evidence: preference.evidence };
    }
    return memory;
  }
  throw Error("Model returned invalid event");
}
export async function advanceLife(now=new Date(), allowed?: Selection | Partial<Record<Phase,Selection>>){
  const { day, active } = lifeWindow(now);
  if (!active) return {day,status:"quiet_hours"};
  const db=database();
  if (directQueueEnabled()) await closeRecordedActivities(now);
  for(const phase of phases){
    const claim=await fetch(db.url+"/erika_life_events?on_conflict=day,task",{method:"POST",headers:{...db.headers,Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({day,task:phase})});
    if(!claim.ok) throw Error("Could not claim life event");
    const path=db.url+"/erika_life_events?day=eq."+day+"&task=eq."+phase;
    let [lease] = await claim.json() as {created_at:string}[];
    if (!lease) {
      const [existing] = await rows<{status:string;created_at:string;attempts:number}>(
        "/erika_life_events?day=eq."+day+"&task=eq."+phase+"&select=status,created_at,attempts"
      );
      if (existing?.status === "done") continue;
      const expired = existing?.status === "running" &&
        Date.now() - Date.parse(existing.created_at) >= 5 * 60_000;
      if (!existing || existing.attempts >= 2 || (existing.status !== "failed" && !expired)) {
        return {day,status:existing?.status??"unavailable",phase};
      }
      const retry = await fetch(path+"&status=eq."+existing.status+"&created_at=eq."+encodeURIComponent(existing.created_at), {
        method:"PATCH", headers:{...db.headers,Prefer:"return=representation"},
        body:JSON.stringify({status:"running",created_at:new Date().toISOString(),attempts:existing.attempts+1})
      });
      if (!retry.ok) throw Error("Could not reclaim life event");
      [lease] = await retry.json();
      if (!lease) return {day,status:"running",phase};
    }
    const claimedPath = path+"&status=eq.running&created_at=eq."+encodeURIComponent(lease.created_at);
    let content:EventData;
    let expected:number;
    let plans:Awaited<ReturnType<typeof scheduledActivity>>[]=[];
    try {
      expected=await conversationRevision("life");
      const [history, profile, continuity, imported] = await Promise.all([
        recentLife(), phase === "social" ? null : readProfile(),
        phase === "background" ? readContinuity("erika","private","",now) : "",
        phase === "social" ? [] : rows<{memory:string}>("/erika_imported_memories?select=memory&order=created_at.asc&limit=16"),
      ]);
      const chat=phase==="memory" ? (await rows<{role:string;text:string}>("/messages?select=role,text&conversation_id=eq.main&type=eq.text&order=created_at.desc&limit=12")).reverse() : [];
      // Keep recent activity, social exchanges, and memories in separate context slices.
      const encoder = new TextEncoder();
      const bounded = <T,>(items:T[], bytes:number) => {
        const result:T[] = [];
        for (const item of [...items].reverse()) {
          const size = encoder.encode(JSON.stringify(item)).byteLength + 1;
          if (size > bytes) continue;
          result.unshift(item);
          bytes -= size;
        }
        return result;
      };
      const wardrobe = phase === "social" ? undefined : await optionalContext("wardrobe_history",()=>Promise.all([
        readCloset(), recentOutfits(),
      ]).then(([closet, outfits]) => ({
        current:closet?.current_outfit?.description.slice(0,280),
        changes:bounded(outfits.slice(0,4).reverse().map(({changed_at,outfit})=>({
          at:changed_at,reason:outfit.reason,clothing:outfit.description.slice(0,180),
        })),650),
      })),undefined);
      const recollections = phase==="social" ? [] : await recallCharacter("erika",day);
      const world = await worldContext(phase==="social" ? characterAudience : ["erika","alex"]);
      const context = phase === "social" ? {
        day,
        characters: socialCharacters,
        ...(world.length ? {world:bounded(world,600)} : {}),
        sharedExchanges: bounded(sharedSocialHistory(history), 2700),
      } : {
        day,
        profile,
        wardrobe,
        ...(world.length ? {world:bounded(world,600)} : {}),
        recollections: bounded(recollections,550),
        activities: bounded(erikaLifeContext(history).filter(event => event.task === "background"), 1500),
        social: bounded(history.filter(event => event.task === "social"), 2700),
        memories: bounded(history.filter(event => event.task === "memory"), 1400),
        imported: bounded(imported, 1000),
        chat: bounded(chat, 1000),
      };
      const system = canon + " " + instructions[phase];
      const continuityPayload = continuity && JSON.stringify({...context, optionalCharacterContinuity:continuity});
      const payload = continuityPayload && encoder.encode(system + continuityPayload).byteLength <= lifeBudget.contextBytes
        ? continuityPayload : JSON.stringify(context);
      if (encoder.encode(system + payload).byteLength > lifeBudget.contextBytes) throw Error("Life context exceeds budget");
      const reply = await generateText(phase, [
        {role:"system",content:system},{role:"user",content:payload},
      ], lifeBudget.outputTokens, lifeBudget.timeoutMs, allowed && "provider" in allowed ? allowed : allowed?.[phase],
      allowed ? day+":"+phase+":"+lease.created_at : undefined,true);
      content=parseEvent(phase,reply);
      if (phase === "background" && "activity" in content) {
        const routines=content.routines=socialRoutines(day);
        plans=await Promise.all([
          scheduledActivity("erika",day,content.activity),
          scheduledActivity("bella",day,routines.Bella.activity,routines.Bella.location),
          scheduledActivity("mia",day,routines.Mia.activity,routines.Mia.location),
        ]);
      }
    } catch(error) {
      const failed=await fetch(claimedPath,{method:"PATCH",headers:db.headers,body:JSON.stringify({status:"failed"})});
      if(!failed.ok) throw Error("Could not record worker failure");
      throw error;
    }
    const saved=await finishWorldLife({
      expected,event_day:day,event_task:phase,owned_at:lease.created_at,body:content,plans,
      recollections:phase==="social" && "turns" in content ? memoriesFromSharedExchange(day,content.turns) : [],
    });
    if (!saved) return {day,status:"superseded",phase};
    if (phase === "background" && "activity" in content) {
      const routines=socialRoutines(day);
      await establishRoutinePlaces([routines.Bella.location,routines.Mia.location]).catch(()=>undefined);
    }
  }
  return {day,status:"done"};
}
