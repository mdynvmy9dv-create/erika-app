import {portlandTime} from "./life-schedule.ts";
import {currentSocialRoutine} from "./social-routines.ts";
import type {SocialCharacter} from "./social-context.ts";

export function socialAvailability(speaker:SocialCharacter,now:Date) {
  const {day,hour}=portlandTime(now);
  const overnight=hour<8 || hour>=23;
  const working=speaker==="Erika" ? hour>=9 && hour<14
    : currentSocialRoutine(speaker,day,hour).busy;
  return {overnight,working};
}

// Live replies are eligible on arrival. Explicit world-state unavailability
// is checked by the leased worker before inference.
export function liveReplyDueAt(now:Date) {
  return now.toISOString();
}
