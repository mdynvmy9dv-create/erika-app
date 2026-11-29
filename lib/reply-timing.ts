import {portlandTime} from "./life-schedule.ts";
import {socialRoutines} from "./social-routines.ts";
import type {SocialCharacter} from "./social-context.ts";

export function socialReplyDelay(speaker:SocialCharacter, message:string, now:Date, engaged:boolean, random=Math.random) {
  const {day,hour}=portlandTime(now);
  const overnight=hour<8 || hour>=23;
  const working=speaker==="Erika" ? hour>=9 && hour<14
    : socialRoutines(day)[speaker].busy && (speaker==="Mia" ? hour>=10 && hour<16 : hour>=11 && hour<17);
  const pace={Erika:2300,Bella:1700,Mia:1300}[speaker];
  const variability=random();
  if (!engaged && (overnight || working)) return (overnight ? 90000 : 40000)+Math.floor(variability*30000);
  return pace+(engaged ? 400 : 2900)+Math.min(4300,message.length*19)+Math.floor(variability*(engaged ? 1700 : 4500));
}
