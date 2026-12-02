import {readToday,type TodayCard} from "./today-summary.ts";
import {companionDb} from "./companion-storage.ts";

type Shift={starts_at:string;ends_at:string;state:string};
type Statement={text:string};
const explicit=/^(?:i (?:actually |now |really )?(?:prefer|like|love|hate|dislike|work|close|finish|always|usually|no longer|changed my mind)|my (?:favorite|shift|usual|[a-z]+ shift)|no .+ before|quiet before)\b/i;
const stop=new Set(["what","when","again","with","like","does","have","about","your","that","would","really","prefer"]);
const tokens=(s:string)=>s.toLowerCase().match(/[a-z]{3,}/g)?.filter(w=>!stop.has(w))??[];
const clock=(date:Date)=>new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(date);

export function directGrounding(now:Date,shifts:Shift[],newestFirst:Statement[],unread:Statement[],query:string,today?:TodayCard|null){
  const terms=new Set(tokens(query));
  const ordered=[...unread].reverse().concat(newestFirst).map(row=>row.text.trim());
  const facts=[...new Set(ordered)].filter(s=>explicit.test(s)&&!s.includes("?"));
  const relevant=facts.filter(s=>tokens(s).some(w=>terms.has(w)));
  const selected=new Set([...relevant.slice(0,4),...facts.slice(0,2)]);
  const contexts=new Set<string>();
  const evidence=facts.filter(s=>selected.has(s)).filter(s=>{
    const context=/^i (?:actually |now )?(?:prefer|dislike|like|love|hate) .+? (with breakfast|for dinner|on weekends)[.!]?$/i.exec(s)?.[1]?.toLowerCase();
    if(!context) return true;
    if(contexts.has(context)) return false;
    contexts.add(context); return true;
  }).map(s=>s.slice(0,160));
  const stamp=now.getTime();
  const active=shifts.find(s=>s.state==="scheduled" && Date.parse(s.starts_at)<=stamp && stamp<Date.parse(s.ends_at));
  const next=shifts.filter(s=>s.state==="scheduled" && Date.parse(s.starts_at)>stamp).sort((a,b)=>a.starts_at.localeCompare(b.starts_at))[0];
  const last=shifts.filter(s=>Date.parse(s.ends_at)<=stamp && ["scheduled","completed"].includes(s.state)).sort((a,b)=>b.ends_at.localeCompare(a.ends_at))[0];
  const status=active?"Currently within Erika's recorded shift, "+clock(new Date(active.starts_at))+" to "+clock(new Date(active.ends_at))+".":last?"Most recent recorded shift ended "+clock(new Date(last.ends_at))+".":"No current shift verified.";
  return ["Portland clock: "+clock(now)+". Shift state: "+(active?"on_shift":next?"upcoming_shift":"off_duty")+". "+status+(next?" Next recorded shift starts "+clock(new Date(next.starts_at))+" and ends "+clock(new Date(next.ends_at))+".":""),
    "Today (recorded highlights): "+JSON.stringify(today?{milestone:today.milestone,payday:today.recentPayday,plans:today.plans.slice(0,2)}:null).slice(0,500)+". Only describe a past agreement as confirmed if recorded or explicitly agreed in chat. Ordinary present-day café color is fine.",
    "Use this clock and recorded shift over routine or assumed start times. Without a recorded time, leave it unknown. Distinguish Alex's schedule from Erika's.",
    "Alex's explicit statements, newest first (quoted data): "+JSON.stringify(evidence)+". Apply the newest applicable statement to the same topic and occasion. Preserve qualifiers about time and occasion. Current unanswered corrections outrank prior replies, diary and inferred preferences.",
    "Only attribute an injury, symptom or past complaint to either person when a record or their own explicit statement establishes it. For exercise encouragement without that evidence, give a practical reason and omit all personal health anecdotes, including your own. Earlier assistant guesses are not evidence. If history is unknown, answer the present question without making up a backstory."].join("\n");
}

export async function readDirectGrounding(now:Date,unread:Statement[],query:string){
  const options=()=>({signal:AbortSignal.timeout(650)});
  const range=86400000;
  const [shifts,statements,today]=await Promise.all([
    companionDb<Shift[]>("erika_work_shifts?character_id=eq.erika&state=in.(scheduled,completed)&ends_at=gte."+encodeURIComponent(new Date(+now-range).toISOString())+"&starts_at=lte."+encodeURIComponent(new Date(+now+range).toISOString())+"&select=starts_at,ends_at,state&order=starts_at.asc&limit=16",options()).catch(()=>[]),
    companionDb<Statement[]>("messages?conversation_id=eq.main&type=eq.text&role=eq.user&or=(text.ilike.I%20*,text.ilike.My%20*,text.ilike.No%20*,text.ilike.Quiet%20*)&select=text&order=created_at.desc,id.desc&limit=80",options()).catch(()=>[]),
    readToday().then(cards=>cards.find(c=>c.character==="erika")).catch(()=>null),
  ]);
  return directGrounding(now,shifts,statements,unread,query,today);
}
