import {companionDb} from "./companion-storage.ts";

type Shift = {starts_at:string; ends_at:string; state:string};
type Turn = {role:string; content:string};
const calendar = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});
const time = new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",minute:"2-digit"});
const label = new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric"});
const dayMs = 86_400_000;
const weekdays = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];

function intent(text:string) {
  const addressed=/\byour (?:next |work )?(?:shift|schedule)|\byou(?:.re)? (?:still |already |currently |be )?(?:working|on (?:the clock|shift|duty)|off (?:work|duty)|at (?:the caf[eé]|work))\b/i;
  if (/\b(?:bella|mia)(?:['’]s)? (?:shift|schedule)\b/i.test(text) && !addressed.test(text)) return false;
  if (addressed.test(text)) return true;
  if (/\b(?:my|his|her) (?:work|shift|schedule)\b/i.test(text)) return false;
  return /\b(?:are you off(?: today| tomorrow| now| yet|\?)|(?:do|did|will) you (?:work\b|clock (?:in|out)|get off work)|(?:what time|when) (?:do|did|will) you (?:start|finish|get off)\b|when.{0,20}(?:shift|work)|(?:shift|work) (?:start|end|today|tomorrow)|working (?:today|tomorrow|now|yet)|(?:has|did|does) the shift|(?:on shift|on the clock)(?: now| yet| today|\?))\b/i.test(text);
}

function target(text:string,now:Date) {
  const today = Date.parse(calendar.format(now)+"T00:00:00Z");
  const named = weekdays.findIndex(day=>new RegExp("\\b"+day+"\\b","i").test(text));
  if (named >= 0) {
    const offset=(named-new Date(today).getUTCDay()+7)%7;
    return today+(offset || (/\bnext\b/i.test(text)?7:0))*dayMs;
  }
  return today+(/\bday after tomorrow\b/i.test(text)?2:/\btomorrow\b/i.test(text)?1:0)*dayMs;
}

export function shiftQuestion(text:string,history:Turn[]) {
  if (intent(text)) return text;
  const follow=/^(?:(?:so|wait|okay|ok|and|but|then)[, —-]*)*(?:what (?:about|time)|when|until when|how (?:long|much longer)|already|really|are you sure|still|you (?:haven.t|have|already|are)|tomorrow|today|at \d|before|after|what if)\b/i;
  if (!follow.test(text.trim())) return null;
  if (/\b(?:dinner|breakfast|lunch|movie|music|gym|training)\b/i.test(text) && !/\b(?:work|shift|clock)\b/i.test(text)) return null;
  const prior=[...history];
  if(prior.at(-1)?.role==="user" && prior.at(-1)?.content===text) prior.pop();
  const chain=[text];
  for(const turn of prior.slice(-4).reverse()){
    if(turn.role!=="user") continue;
    chain.unshift(turn.content);
    if(intent(turn.content)){
      const dated=chain.slice(1).reverse().find(part=>/\b(?:tomorrow|today|next|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(part));
      return dated ?? chain.join(" ");
    }
    if(!follow.test(turn.content.trim())) break;
  }
  return null;
}

export function shiftAnswer(question:string,now:Date,rows:Shift[]) {
  const instant=+now;
  if (/\b(?:week|month|weekend|yesterday|tonight at|in \d+ days)\b|\b\d{1,2}[/-]\d{1,2}\b/i.test(question)) return "Which day should I check? You can give me a weekday.";
  const day=target(question,now);
  const iso=new Date(day).toISOString().slice(0,10);
  const today=calendar.format(now)===iso;
  const shifts=rows.filter(s=>s.state==="scheduled" || s.state==="completed").sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
  const active=shifts.find(s=>s.state==="scheduled" && Date.parse(s.starts_at)<=instant && instant<Date.parse(s.ends_at));
  const next=shifts.find(s=>s.state==="scheduled" && Date.parse(s.starts_at)>instant);
  const range=(s:Shift)=>time.format(new Date(s.starts_at))+" to "+time.format(new Date(s.ends_at));
  if(today && /\bnext (?:work )?shift\b/i.test(question)) {
    const current=active?"I’m on shift now, "+range(active)+". ":"";
    return current+(next?"My next shift is "+label.format(new Date(next.starts_at))+", "+range(next)+".":"I don’t have another shift on my schedule yet.");
  }
  if(today && active) return "I’m on shift now, "+range(active)+".";
  const same=shifts.filter(s=>calendar.format(new Date(s.starts_at))<=iso && calendar.format(new Date(Date.parse(s.ends_at)-1))>=iso);
  if(!same.length) return "I don’t have a shift on my schedule for "+(today?"today":label.format(new Date(day+dayMs/2)))+".";
  if(!today) return "I’m scheduled "+same.map(range).join(" and ")+".";
  const later=same.find(s=>s.state==="scheduled" && Date.parse(s.starts_at)>instant);
  return later?"I’m off right now. My shift is "+range(later)+".":"I’m off now. My shift ended at "+time.format(new Date(same[same.length-1].ends_at))+".";
}

export async function recordedShiftReply(text:string,history:Turn[],now:Date) {
  const question=shiftQuestion(text,history);
  if(!question) return null;
  const day=target(question,now);
  const base="erika_work_shifts?character_id=eq.erika&select=starts_at,ends_at,state&order=starts_at.asc";
  const [local,next]=await Promise.all([
    companionDb<Shift[]>(base+"&state=in.(scheduled,completed)&ends_at=gt."+new Date(day).toISOString()+"&starts_at=lt."+new Date(day+2*dayMs).toISOString()),
    /\bnext (?:work )?shift\b/i.test(question)?companionDb<Shift[]>(base+"&state=eq.scheduled&starts_at=gt."+now.toISOString()+"&limit=1"):[],
  ]);
  return shiftAnswer(question,now,[...local,...next.filter(s=>!local.some(t=>t.starts_at===s.starts_at))]);
}
