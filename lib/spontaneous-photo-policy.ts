export const spontaneousCharacters = ["erika","bella","mia"] as const;
type Character = typeof spontaneousCharacters[number];
export type SpontaneousPolicy = {
  byCharacter: Record<Character,number>;
  startHour: number;
  endHour: number;
};

export const defaultSpontaneousPolicy:SpontaneousPolicy = {
  byCharacter:{erika:0,bella:0,mia:0},
  startHour:10,
  endHour:19,
};

export function isSpontaneousPolicy(input:unknown):input is SpontaneousPolicy {
  if (!input || typeof input!=="object") return false;
  const value=input as Partial<SpontaneousPolicy>;
  const {startHour,endHour,byCharacter}=value;
  return typeof startHour==="number" && Number.isInteger(startHour) && startHour>=0 && startHour<=23 &&
    typeof endHour==="number" && Number.isInteger(endHour) && endHour>=0 && endHour<=23 && startHour!==endHour &&
    !!byCharacter && spontaneousCharacters.every(name=>Number.isInteger(byCharacter[name]) && byCharacter[name]>=0 && byCharacter[name]<=3);
}

export function spontaneousEligible(policy:SpontaneousPolicy,name:Character,day:string,hour:number) {
  const {startHour,endHour}=policy;
  const withinHours=startHour<endHour ? hour>=startHour && hour<endHour : hour>=startHour || hour<endHour;
  if (!withinHours) return false;
  const episode=new Date(day+"T12:00:00Z");
  const weekday=episode.getUTCDay();
  const offset=Math.floor(episode.getTime()/604800000+3/7)%7;
  const receiveSlots={erika:[1,3,6],bella:[0,2,5],mia:[1,4,6]};
  return receiveSlots[name].slice(0,policy.byCharacter[name]).some(slot=>(slot+offset)%7===weekday);
}
