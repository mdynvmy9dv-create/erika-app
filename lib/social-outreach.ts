import {currentSocialRoutine} from "./social-routines.ts";
import {displayableChatText} from "./chat-text.ts";
import {chatCharacterStyle,textingStyle} from "./chat-style.ts";
import {generateText,selections} from "./model-router.ts";
import {stagingGrok} from "./grok-staging.ts";
import {companionDb} from "./companion-storage.ts";
import {portlandTime} from "./life-schedule.ts";
import {socialRoutines} from "./social-routines.ts";

export type CharacterOutreach = {character_id:"bella"|"mia";day:string;message:string;created_at:string};

export function planCharacterOutreach(now:Date):Pick<CharacterOutreach,"character_id"|"day"|"message">[] {
  const {day,hour} = portlandTime(now);
  const weekday = new Date(day+"T12:00:00Z").getUTCDay();
  if (hour < 17 || hour >= 19) return [];
  const routines = socialRoutines(day);
  if ([0,2,5].includes(weekday)) {
    return [{character_id:"bella",day,message:routines.Bella.busy
      ? "Just taking a breather after the jewelry counter. How’s your evening looking?"
      : "Had a good wander around the vintage shops today. Did you get up to anything fun?"}];
  }
  if ([1,4,6].includes(weekday)) {
    return [{character_id:"mia",day,message:weekday===6
      ? "Finally wrapping up my shift. Thinking of grabbing something to eat. What are you up to?"
      : "Taking a break from studying. Tell me one thing that happened in your day."}];
  }
  return [];
}

export async function deliverCharacterOutreach(now:Date) {
  const plan = planCharacterOutreach(now);
  if (!plan.length) return;
  const [settings] = await companionDb<{proactive:boolean}[]>("erika_delivery_settings?id=eq.1&select=proactive");
  if (!settings?.proactive) return;
  const [slot]=plan;
  const route=(await selections()).background;
  let message=slot.message;
  if (route.provider==="xai" && route.model===stagingGrok) {
    const name=slot.character_id==="bella" ? "Bella" : "Mia";
    const {hour}=portlandTime(now);
    const activity=currentSocialRoutine(name,slot.day,hour);
    if (activity.busy) return;
    const recent=await recentCharacterOutreach(slot.character_id);
    const raw=await generateText("background",[
      {role:"system",content:`You are ${name}. ${textingStyle} ${chatCharacterStyle[name]} Consider sending Alex a brief proactive text. Stick to the given context and don't imply he attended anything. Avoid repeating recent messages. Return JSON with message, or null when there is nothing worth sending.`},
      {role:"user",content:JSON.stringify({plannedActivity:activity.activity,currentPlace:activity.location,
        recentTexts:recent.slice(0,3).map(item=>item.message)})},
    ],120,7000,route,"outreach:"+slot.character_id+":"+slot.day,true).catch(()=>null);
    if (!raw) return;
    const parsed=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,""));
    const reply=displayableChatText(parsed?.message);
    if (!reply) return;
    message=reply;
  }
  await companionDb("erika_character_outreach?on_conflict=character_id,day",{
    method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({...slot,message}),
  });
}

export async function recentCharacterOutreach(thread:"bella"|"mia") {
  return companionDb<CharacterOutreach[]>("erika_character_outreach?character_id=eq."+thread+"&select=*&order=day.desc&limit=20");
}
