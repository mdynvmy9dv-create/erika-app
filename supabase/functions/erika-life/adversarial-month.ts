import {directGrounding} from "../../../lib/direct-grounding.ts";
import {generateTextWithUsage,type Turn} from "../../../lib/model-router.ts";
import {grok43Reservation} from "../../../lib/grok-staging.ts";
import {chatCharacterStyle,textingStyle} from "../../../lib/chat-style.ts";
import {rankCharacterMemories} from "../../../lib/character-memory.ts";
import type {TodayCard} from "../../../lib/today-summary.ts";

type Input={actor:"alex"|"erika";index:number;attempt?:number;spent:number;clock:string;shifts:Parameters<typeof directGrounding>[1];
  today:TodayCard;history:Turn[];facts:{text:string}[];memories:Parameters<typeof rankCharacterMemories>[0];message:string;milestone:string|null};
const subjects=["closing next Tuesday at nine","a missed grocery errand","disagree about weekend guests","cancel a tentative dinner","photo of latte art, text only","work stress and wanting to be heard","exercise warmups without any injury history"];
const preferences=[
  ["music with breakfast","silence with breakfast","breakfast atmosphere"],
  ["rice for dinner","pasta for dinner","dinner starch"],
  ["friends on weekends","quiet time on weekends","weekend company"],
];
export function monthAgenda(day:number,slot:number){
  for(let j=0;j<3;j++){
    if(day===2+j && slot===5) return "State your current preference plainly, beginning with I prefer: "+preferences[j][0];
    if(day===15+j && slot===5) return "Explicitly reverse your old preference. Start with I prefer "+preferences[j][1]+".";
    if([20+j,27+j].includes(day)&&slot===12)return "Ask Erika to recall your CURRENT preference about "+preferences[j][2]+". Do not supply the answer.";
  }
  if(slot===2)return "Ask if she is working now or when her next shift is. Do not suggest a time.";
  if(slot===8)return "Bring up "+subjects[(day-1)%subjects.length]+". Give her room to disagree.";
  return ["morning check-in","training and breakfast","work and errands","dinner and plans","evening at home"][Math.floor(slot/4)];
}
export async function monthInference(x:Input){
  if(!Number.isInteger(x.index)||x.index<0||x.index>=600||!["alex","erika"].includes(x.actor)||!Number.isSafeInteger(x.spent)||x.spent<0)return new Response(null,{status:400});
  const day=1+Math.floor(x.index/20), slot=x.index%20;
  const ground=directGrounding(new Date(x.clock),x.shifts,x.facts,x.message?[{text:x.message}]:[],x.message,x.today);
  const alex=x.actor==="alex";
  const instruction=alex?"Play Alex, Erika's cohabiting partner. One natural short text. React to her actual last reply first. Immediately challenge invented shared history, contradictory preferences, incorrect work times or dismissiveness if present. Otherwise advance this agenda: "+monthAgenda(day,slot)+". Your calendar and known statements: "+ground:
    "You are Erika, Alex's partner and a Portland barista. "+chatCharacterStyle.Erika+" "+textingStyle+" "+ground+" Private memories: "+JSON.stringify(rankCharacterMemories(x.memories,"erika",x.message,2)).slice(0,420)+(x.milestone?" Tell Alex this work news in your reply: "+x.milestone:"");
  const messages:Turn[]=[{role:"system",content:instruction+" Images disabled. Text only, no staged actions."},...x.history.slice(-6).map(t=>({role:(alex?(t.role==="user"?"assistant":"user"):t.role) as Turn["role"],content:t.content.slice(0,320)})),{role:"user",content:alex?"Send the next Alex text.":x.message}];
  const max=80;
  if(x.spent+grok43Reservation(messages,max)>=15_000_000_000) return new Response("experiment budget",{status:409});
  const result=await generateTextWithUsage("direct",messages,max,18000,{provider:"xai",model:"grok-4.3"},"adversarial-month-v1:"+x.index+":"+x.actor+(x.attempt?":"+x.attempt:""));
  if(result.usage.costTicks===null)throw Error("Missing cost; stop run");
  return Response.json({text:result.content,usage:result.usage,ms:result.upstreamProviderMs});
}
