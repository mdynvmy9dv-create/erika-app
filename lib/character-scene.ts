import {companionDb} from "./companion-storage.ts";
import {loadState,clothingLine,type ErikaState} from "./erika.ts";
import {portlandTime} from "./life-schedule.ts";
import {activeRoom} from "./shared-world-store.ts";
import {currentSocialRoutine} from "./social-routines.ts";
import {getEnvironmentById,getVisualEnvironment,getRoutinePlace} from "./visual-environments.ts";
import {clothingActivity} from "./wardrobe-routine.ts";
import {readCloset} from "./wardrobe-store.ts";
import type {WorldEntry} from "./shared-world.ts";

type Character = "erika"|"bella"|"mia";

export async function readCharacterSnapshot(character:Character,now=new Date(),legacyState?:ErikaState) {
  const {day,hour}=portlandTime(now);
  const personScope="participants=cs.%7B"+character+"%7D&audience=cs.%7B"+character+"%7D";
  const time=encodeURIComponent(now.toISOString());
  const [room,world,closet,state,life]=await Promise.all([
    activeRoom(character),
    companionDb<Pick<WorldEntry,"kind"|"title">[]>("erika_world_current?"+personScope+
      "&state=eq.current&kind=in.(location,activity)&or=(starts_at.is.null,starts_at.lte."+time+
      ")&and=(or(ends_at.is.null,ends_at.gt."+time+"))&select=kind,title&order=recorded_at.desc&limit=12"),
    character==="erika" ? readCloset() : undefined,
    character==="erika" ? legacyState ?? loadState() : undefined,
    character==="erika" ? companionDb<{content?:{energy?:string}}[]>(
      "erika_life_events?task=eq.background&status=eq.done&day=eq."+day+"&select=content&limit=1") : [],
  ]);
  const routine=character==="erika" ? null : currentSocialRoutine(character==="bella" ? "Bella" : "Mia",day,hour);
  const currentActivity=world.find(entry=>entry.kind==="activity")?.title;
  const actualLocation=world.find(entry=>entry.kind==="location")?.title;
  const scheduled=clothingActivity(now);
  const persistedLocation=state?.location;
  const outfit=closet?.current_outfit ?? null;
  const environment=room ? await getEnvironmentById(room.environment_id) : actualLocation
    ? await getVisualEnvironment(null,actualLocation) ?? await getRoutinePlace(actualLocation)
    : routine ? await getRoutinePlace(routine.location)
    : await getVisualEnvironment(null,persistedLocation) ??
      (!persistedLocation ? await getVisualEnvironment({...scheduled,items:[],description:""}) : null);
  return {
    room,environment,outfit,
    location:room ? environment?.name ?? room.environment_id : actualLocation ?? routine?.location ?? environment?.name ?? persistedLocation ?? "",
    activity:room?.activity ?? currentActivity ?? routine?.activity ?? scheduled.reason,
    clothing:outfit?.description ?? routine?.outfit ?? (state ? clothingLine(state) : ""),
    busy:!!room || (currentActivity ? /^(asleep|phone unavailable)$/i.test(currentActivity) : !!routine?.busy),
    energy:life[0]?.content?.energy?.slice(0,100),
  };
}

export async function readErikaScene(now=new Date(),legacyState?:ErikaState) {
  return readCharacterSnapshot("erika",now,legacyState);
}

export async function readSocialScene(character:"Bella"|"Mia",now=new Date()) {
  const snapshot=await readCharacterSnapshot(character==="Bella" ? "bella" : "mia",now);
  return {...snapshot,outfit:snapshot.clothing};
}
