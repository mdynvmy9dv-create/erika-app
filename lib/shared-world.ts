export const worldPeople = ["alex","erika","bella","mia"] as const;
export const worldKinds = ["fact","location","event","activity","relationship","experience","possession","commitment","project","goal"] as const;
export const worldStates = ["proposed","confirmed","current","completed","canceled","missed"] as const;

export type WorldPerson = typeof worldPeople[number];
export type CalendarResponse = "accepted" | "declined" | "tentative_defer" |
  {decision:"counter_propose"; starts_at:string; ends_at:string};

export type WorldEntry = {
  id:string; revision:number; kind:typeof worldKinds[number]; title:string; detail:string;
  state:typeof worldStates[number]; audience:WorldPerson[]; participants:WorldPerson[];
  organizer?:WorldPerson|null; rsvps?:Partial<Record<WorldPerson,CalendarResponse>>;
  repeat_interval?:"daily"|"weekly"|null; occurrence_of?:string|null; action?:"send_follow_up"|null;
  photo_paths?:string[];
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
    (entry.organizer==null || entry.audience.includes(entry.organizer)) &&
    (entry.repeat_interval==null || (["daily","weekly"].includes(entry.repeat_interval) && !!entry.starts_at && !!entry.ends_at && entry.kind==="event")) &&
    (entry.photo_paths===undefined || (Array.isArray(entry.photo_paths) && entry.photo_paths.length<=20 &&
      entry.photo_paths.every(path=>typeof path==="string" && /^\/api\/photos\/[a-z0-9_-][a-z0-9_.-]*\.(jpg|jpeg|png|webp)$/i.test(path)))) &&
    (entry.action==null || (entry.action==="send_follow_up" && entry.kind==="commitment" && !!entry.starts_at && entry.audience.includes("alex") && !!entry.organizer)) &&
    (entry.rsvps===undefined || (!!entry.rsvps && !Array.isArray(entry.rsvps) && typeof entry.rsvps==="object" &&
      Object.entries(entry.rsvps).every(([person,response])=>entry.participants?.includes(person as WorldPerson) && entry.audience.includes(person as WorldPerson) && (response==="accepted" || response==="declined" || (person!=="alex" && (response==="tentative_defer" ||
        (!!response && typeof response==="object" && response.decision==="counter_propose" &&
          !!response.starts_at && !!response.ends_at && timestamp(response.starts_at) && timestamp(response.ends_at) &&
          Date.parse(response.ends_at)>Date.parse(response.starts_at)))))))) &&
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
