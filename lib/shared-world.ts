export const worldPeople = ["alex","erika","bella","mia"] as const;
export const worldKinds = ["fact","location","event","activity","relationship","experience","possession","commitment","project","goal"] as const;
export const worldStates = ["proposed","confirmed","current","completed","canceled","missed"] as const;

export type WorldPerson = typeof worldPeople[number];
export type WorldEntry = {
  id:string; revision:number; kind:typeof worldKinds[number]; title:string; detail:string;
  state:typeof worldStates[number]; audience:WorldPerson[]; participants:WorldPerson[];
  starts_at:string|null; ends_at:string|null; source:string; recorded_at?:string;
};

export const groupAudience = [...worldPeople];
export const characterAudience:WorldPerson[] = ["erika","bella","mia"];

export function validWorldEntry(input:unknown):input is WorldEntry {
  if (!input || typeof input!=="object") return false;
  const entry=input as WorldEntry;
  const people = (value:unknown): value is WorldPerson[] => Array.isArray(value) &&
    value.length<=worldPeople.length && new Set(value).size===value.length && value.every(person=>worldPeople.includes(person));
  const timestamp = (value:unknown) => value===null || (typeof value==="string" &&
    /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)));
  return typeof entry.id==="string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(entry.id) &&
    Number.isSafeInteger(entry.revision) && entry.revision>=0 && worldKinds.includes(entry.kind) &&
    worldStates.includes(entry.state) && typeof entry.title==="string" && entry.title.trim().length>0 && entry.title.length<=140 &&
    typeof entry.detail==="string" && entry.detail.length<=1200 && people(entry.audience) && entry.audience.length>0 &&
    people(entry.participants) && timestamp(entry.starts_at) && timestamp(entry.ends_at) &&
    (!entry.ends_at || (!!entry.starts_at && Date.parse(entry.ends_at)>=Date.parse(entry.starts_at)));
}

export function knownWorldEntries(entries:WorldEntry[],audience:WorldPerson[]) {
  const newest = new Map<string,WorldEntry>();
  for (const entry of entries) {
    if ((newest.get(entry.id)?.revision ?? -1)<entry.revision) newest.set(entry.id,entry);
  }
  return audience.length ? [...newest.values()].filter(entry=>audience.every(person=>entry.audience.includes(person))) : [];
}

export function calendarConflicts(entries:WorldEntry[],candidate:WorldEntry) {
  if (!candidate.starts_at || !candidate.ends_at || candidate.state!=="confirmed") return [];
  const start=Date.parse(candidate.starts_at),end=Date.parse(candidate.ends_at);
  return entries.filter(entry=>entry.id!==candidate.id && entry.state==="confirmed" &&
    entry.starts_at && entry.ends_at && Date.parse(entry.starts_at)<end && Date.parse(entry.ends_at)>start &&
    entry.participants.some(person=>candidate.participants.includes(person)));
}
