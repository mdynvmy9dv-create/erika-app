import {companionDb,companionRpc} from "./companion-storage.ts";
import {knownWorldEntries,validWorldEntry,type WorldEntry,type WorldPerson} from "./shared-world.ts";

export function ownerWorld() {
  return companionDb<WorldEntry[]>("erika_world_current?order=recorded_at.desc&limit=100");
}

export function worldHistory(id:string) {
  return companionDb<WorldEntry[]>("erika_world_revisions?id=eq."+id+"&order=revision.desc&limit=50");
}

type Character = Exclude<WorldPerson,"alex">;
type WorldWriter = "owner" | "conversation" | "calendar" | "life";
export class WorldValidationError extends Error {}

export function validateWorldMutation(entry:WorldEntry,writer:WorldWriter,previous?:WorldEntry) {
  if (!validWorldEntry(entry) || (entry.starts_at && entry.ends_at &&
      Date.parse(entry.ends_at)<=Date.parse(entry.starts_at))) throw new WorldValidationError("Invalid world entry");
  if (previous?.id===entry.id && entry.kind!==previous.kind)
    throw new WorldValidationError("Cannot change an existing entry’s kind");
  if (previous && ["completed","canceled","missed"].includes(previous.state) && previous.state!==entry.state)
    throw new WorldValidationError("Cannot reopen a closed world entry");
  if (writer==="life" && (entry.kind!=="activity" || entry.state!=="proposed" || entry.revision!==0 ||
      entry.participants.length!==1 || entry.audience.length!==1 || entry.audience[0]!==entry.participants[0] ||
      entry.participants[0]==="alex")) throw new WorldValidationError("Life plans require one fictional participant");
  if (writer==="calendar") {
    if (entry.kind==="experience" && entry.participants.includes("alex"))
      throw new WorldValidationError("Calendar cannot record owner attendance");
    if (!entry.occurrence_of && entry.rsvps?.alex!==previous?.rsvps?.alex)
      throw new WorldValidationError("Calendar cannot respond for the owner");
    if (previous && entry.audience.some(person=>!previous.audience.includes(person)))
      throw new WorldValidationError("Calendar cannot expand the audience");
  }
  return entry;
}

export async function appendWorld(entry:WorldEntry,writer:WorldWriter="owner") {
  const [previous]=entry.revision===0 ? [] : await companionDb<WorldEntry[]>(
    "erika_world_current?id=eq."+encodeURIComponent(entry.id)+"&limit=1");
  if ((previous?.revision ?? 0)!==entry.revision) return [];
  validateWorldMutation(entry,writer,previous);
  const schedule=entry.state==="confirmed" && !!entry.starts_at && ["activity","event","commitment"].includes(entry.kind);
  return companionRpc<WorldEntry[]>(schedule ? "erika_confirm_world_schedule" : "erika_world_append",
    {entry,expected:entry.revision});
}

export type RoomPresence = {id:string; environment_id:string; participants:Character[]; activity:string;
  started_at:string; ended_at:string|null};
const rooms = "erika_room_sessions";
const roomFields = "id,environment_id,participants,activity,started_at,ended_at";
const roomId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function activeRoom(person?:Character) {
  const scope=person ? "&participants=cs.%7B"+person+"%7D" : "";
  const [room]=await companionDb<RoomPresence[]>(rooms+"?ended_at=is.null"+scope+"&select="+roomFields+"&limit=1");
  return room ?? null;
}

export function openRoom(id:string,place:string,participants:Character[],activity:string) {
  if (!roomId.test(id) || !/^[a-z0-9-]{1,80}$/.test(place) || !participants.length || participants.length>3 ||
    new Set(participants).size!==participants.length || participants.some(person=>!["erika","bella","mia"].includes(person)) ||
    !activity.trim() || activity.length>180) throw new WorldValidationError("Invalid room presence");
  return companionRpc<RoomPresence[]>("erika_open_world_room",{room_id:id, place, people:participants, room_activity:activity});
}

export async function closeRoom(id:string) {
  if (!roomId.test(id)) throw new WorldValidationError("Invalid room ID");
  return companionDb(rooms+"?id=eq."+id+"&ended_at=is.null",{
    method:"PATCH",body:JSON.stringify({ended_at:new Date().toISOString()}),
  });
}

export async function persistErikaState(expected:string,patch:Record<string,string|null>) {
  const permitted=["location","top","bottom","underwear","shoes","pose","scene_at"];
  if (!Number.isFinite(Date.parse(expected)) || Object.entries(patch).some(([key,value])=>
    !permitted.includes(key) || (value===null ? ["location","pose","scene_at"].includes(key) :
      typeof value!=="string" || value.length>180 || !value.trim())))
    throw new WorldValidationError("Invalid character state change");
  if (patch.location && await activeRoom("erika")) throw new WorldValidationError("Close the room before relocating");
  const [row]=await companionDb<{updated_at:string}[]>("erika_state?id=eq.1&updated_at=eq."+encodeURIComponent(expected),{
    method:"PATCH",headers:{Prefer:"return=representation"},
    body:JSON.stringify({...patch,updated_at:new Date(Math.max(Date.now(),Date.parse(expected)+1)).toISOString()}),
  });
  return row;
}

export async function persistClosetRevision<T>(revision:number,patch:object) {
  if (!Number.isSafeInteger(revision) || revision<0) throw new WorldValidationError("Invalid wardrobe revision");
  const [row]=await companionDb<T[]>("erika_closet?id=eq.1&revision=eq."+revision,{
    method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({...patch,revision:revision+1}),
  });
  return row;
}

export async function finishWorldLife(input:{expected:number;event_day:string;event_task:string;owned_at:string;
  body:unknown;plans:WorldEntry[];recollections:unknown[]}) {
  for (const plan of input.plans) validateWorldMutation(plan,"life");
  return companionRpc<boolean>("erika_finish_life_revision",input);
}

export async function worldContext(audience:WorldPerson[]) {
  if (!audience.length) return [];
  // Resolve latest revisions on the server before filtering by visibility. A
  // previously announced record cannot leak after a newer revision is private.
  const rows=await companionDb<WorldEntry[]>("erika_world_current?audience=cs."+encodeURIComponent("{"+audience.join(",")+"}")+"&order=recorded_at.desc&limit=12");
  return knownWorldEntries(rows,audience).slice(0,8).map(({kind,title,detail,state,starts_at,ends_at})=>({
    kind,title,detail:detail.slice(0,240),state,starts_at,ends_at,
  }));
}

export async function scheduledActivity(person:Exclude<WorldPerson,"alex">,day:string,title:string,location?:string):Promise<WorldEntry> {
  const id=await worldId("routine:"+person+":"+day);
  return {id,revision:0,kind:"activity",title:title.slice(0,140),
    detail:location ? "Scheduled location: "+location : "Scheduled activity; completion has not been reported.",
    state:"proposed",audience:[person],participants:[person],starts_at:null,ends_at:null,
    source:"Fictional routine for "+day};
}

export async function phoneUnavailableUntil(person:Exclude<WorldPerson,"alex">,now:Date) {
  const time=encodeURIComponent(now.toISOString());
  const rows=await companionDb<{ends_at:string}[]>("erika_world_current?kind=eq.activity&state=eq.current"+
    "&title=in.(Asleep,Phone%20unavailable)&participants=cs.%7B"+person+"%7D&audience=cs.%7B"+person+"%7D"+
    "&starts_at=lte."+time+"&ends_at=gt."+time+"&select=ends_at&order=ends_at.desc&limit=1");
  return rows[0]?.ends_at;
}

export async function worldId(key:string) {
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key)));
  const encoded=Array.from(digest.slice(0,16),byte=>byte.toString(16).padStart(2,"0")).join("");
  return [encoded.slice(0,8),encoded.slice(8,12),encoded.slice(12,16),encoded.slice(16,20),encoded.slice(20)].join("-");
}

export async function saveConversationPlan(entry:WorldEntry) {
  const [stored] = await companionDb<WorldEntry[]>("erika_world_current?id=eq."+entry.id+"&limit=1");
  if (!stored) return appendWorld(entry,"conversation");
  if (stored.source !== entry.source || stored.state !== "proposed" || entry.state !== "confirmed") return;
  return appendWorld({...entry,revision:stored.revision},"conversation");
}
