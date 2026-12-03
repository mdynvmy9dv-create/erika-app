import {recordedShiftReply,shiftQuestion} from "./direct-shift-gate.ts";
import {portlandTime} from "./life-schedule.ts";
import type {SocialTurn,SocialThread} from "./social-threads.ts";

export async function socialShiftReply(speaker:SocialTurn["speaker"],thread:SocialThread,message:string,history:SocialTurn[],now:Date) {
  const turns=history.filter(turn=>turn.thread===thread && turn.status==="done" && turn.speaker===speaker && !turn.initiated_by_character);
  const context=turns.slice(-2).flatMap(turn=>[
    {role:"user",content:turn.message},
    {role:"assistant",content:turn.reply ?? ""},
  ]);
  if(speaker==="Erika") return recordedShiftReply(message,context,now);
  const question=shiftQuestion(message,context);
  if(!question) return null;
  const {day,hour}=portlandTime(now);
  if (/\b(?:next|tomorrow|week|weekend|sunday|monday|tuesday|wednesday|thursday|friday|saturday|yesterday)\b/i.test(question)) {
    return speaker==="Bella"
      ? "My usual jewelry-store hours are Tuesday through Saturday, 11 a.m. to 5 p.m."
      : "classes on weekdays, and my saturday work shift is 10 to 4.";
  }
  const weekday=new Date(day+"T12:00:00Z").getUTCDay();
  if(speaker==="Bella") {
    if(weekday<2) return "I’m off from the jewelry store today.";
    if(hour<11) return "I’m off right now. I start at 11 a.m. today.";
    if(hour>=17) return "I’m off now. My shift ended at 5 p.m.";
    return "I’m at the jewelry store now. I’m here until 5 p.m.";
  }
  if(weekday===0) return "no shift today.";
  if(weekday!==6) return "weekday classes today. my part-time shift is saturday.";
  if(hour<10) return "off right now. i start at 10.";
  if(hour>=16) return "off now. i finished at 4.";
  return "at work now, till 4.";
}
