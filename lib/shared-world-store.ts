import {companionDb,companionRpc} from "./companion-storage.ts";
import {knownWorldEntries,type WorldEntry,type WorldPerson} from "./shared-world.ts";

export function ownerWorld() {
  return companionDb<WorldEntry[]>("erika_world_current?order=recorded_at.desc&limit=100");
}

export function worldHistory(id:string) {
  return companionDb<WorldEntry[]>("erika_world_revisions?id=eq."+id+"&order=revision.desc&limit=50");
}

export function appendWorld(entry:WorldEntry) {
  return companionRpc<WorldEntry[]>("erika_world_append",{entry,expected:entry.revision});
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

export async function recordScheduledActivity(person:Exclude<WorldPerson,"alex">,day:string,title:string,location?:string) {
  const id=await worldId("routine:"+person+":"+day);
  await appendWorld({id,revision:0,kind:"activity",title:title.slice(0,140),
    detail:location ? "Scheduled location: "+location : "Scheduled activity; completion has not been reported.",
    state:"proposed",audience:[person],participants:[person],starts_at:null,ends_at:null,
    source:"Fictional routine for "+day});
}

export async function worldId(key:string) {
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key)));
  const encoded=Array.from(digest.slice(0,16),byte=>byte.toString(16).padStart(2,"0")).join("");
  return [encoded.slice(0,8),encoded.slice(8,12),encoded.slice(12,16),encoded.slice(16,20),encoded.slice(20)].join("-");
}

export async function saveConversationPlan(entry:WorldEntry) {
  const [stored] = await companionDb<WorldEntry[]>("erika_world_current?id=eq."+entry.id+"&limit=1");
  if (!stored) return appendWorld(entry);
  if (stored.source !== entry.source || stored.state !== "proposed" || entry.state !== "confirmed") return;
  return appendWorld({...entry,revision:stored.revision});
}
