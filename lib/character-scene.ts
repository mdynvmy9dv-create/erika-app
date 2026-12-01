import {portlandTime} from "./life-schedule.ts";
import {currentSocialRoutine} from "./social-routines.ts";
import {getVisualEnvironment,getRoutinePlace} from "./visual-environments.ts";
import {clothingActivity} from "./wardrobe-routine.ts";
import {advanceWardrobe,readCloset,requestedGymOutfit} from "./wardrobe-store.ts";

export async function readErikaScene(now=new Date(),changeForGym=false,legacyLocation?:string,preview=false) {
  const activity=clothingActivity(now);
  // Where Erika is and what she is wearing are separate facts. Changing into
  // gym clothes at home must not move her to the gym.
  const [outfit,environment]=await Promise.all([
    (preview ? readCloset().then(row=>row?.current_outfit?.day===activity.day ? row.current_outfit : null)
      : changeForGym ? requestedGymOutfit(now) : advanceWardrobe(now)).catch(()=>null),
    getVisualEnvironment({day:activity.day,occasion:activity.occasion,reason:activity.reason,items:[],description:""},
      activity.occasion==="evening" ? legacyLocation : undefined).catch(()=>null),
  ]);
  return {outfit,environment,activity:activity.reason};
}

export async function readSocialScene(character:"Bella"|"Mia",now=new Date()) {
  const {day,hour}=portlandTime(now);
  const routine=currentSocialRoutine(character,day,hour);
  return {...routine,environment:await getRoutinePlace(routine.location).catch(()=>null)};
}
