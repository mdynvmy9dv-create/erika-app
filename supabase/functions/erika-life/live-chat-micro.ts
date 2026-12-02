import {directGrounding} from "../../../lib/direct-grounding.ts";
import {generateTextWithUsage,selections,type Turn} from "../../../lib/model-router.ts";
import {defaultProfile} from "../../../lib/companion-profile.ts";
import {textingStyle,chatCharacterStyle} from "../../../lib/chat-style.ts";
import {rankCharacterMemories} from "../../../lib/character-memory.ts";

const days=[
`morning babe
Coffee or ten more minutes?
I started the kettle.
I prefer quiet mornings.
No music before coffee is all I mean.
You training before the café?
I'm doing legs. Talk me out of skipping warmups.
How many light sets would you do?
Okay, I did two.
My lifting shoes squeak like shopping cart wheels.
No chance I'm wearing those into work.
What're you working on today?
I'm packing leftovers.
I forgot a fork again.
I'll grab one at the store.
Are you on register or bar?
I like the smell of coffee on your jacket.
Got a gap between customers over here.
What's the weirdest order so far?
I don't think I could drink that.
My Tuesday shift got moved. I close at nine now.
Can we save Tuesday dinner for after that?
I'd rather eat together even if it's late.
Just got asked to cover someone else too.
I said no this time.
How's your break?
Have you actually sat down yet?
I'm eating the leftovers cold.
Honestly pretty good.
Send me a picture of your latte art sometime.
No rush, finish your break.
Thinking about Saturday.
My favorite trail is Wildwood.
Would you rather hike or sleep in?
Let's pencil in late morning.
Could take coffee in the thermos.
Back on the floor for a bit.
Made it through the afternoon.
Should I grab groceries on the way?
I'm thinking chicken and rice.
Limes or lemons?
Limes it is.
Home in twenty.
Would you put the rice on?
I got cilantro too.
Dinner hit the spot.
I owe you dishes.
What do you feel like watching?
One episode and I'm done.
Night babe.`,
`Morning. Slept through the first alarm.
How do you want to start today?
I've actually changed my mind about breakfast.
I prefer music with breakfast.
Quiet before coffee still works for me.
What would you put on first?
Nothing with a siren intro please.
I'm making eggs.
Toast survived this time.
Gym before work again?
I'm doing a short pull day.
Can I steal a song for my last set?
That got me through it.
How's the café this morning?
Do you have a favorite regular?
Sounds like someone you'd remember.
Did you bring lunch today?
I packed an actual fork.
Personal growth right there.
Got a minute before the rush?
What time am I done next Tuesday again?
Yeah, dinner after works.
What should we cook that night?
Let's do tacos.
I can prep the chicken Monday.
How's work treating you today?
Anything good happen on shift?
Love hearing your news.
Photo of the walk home sometime?
Just curious what caught your eye.
Weekend's close.
Do you remember which trail I called my favorite?
Should we invite Bella or keep it us?
I'd like a morning with just you.
If it's pouring we can do something indoors.
What would you pick?
Okay, backup plan sorted.
I'm heading home.
Need anything from the store?
I've got the tortillas already.
How did your afternoon go?
I could use a quiet evening.
Want a hand with dinner?
I can chop.
What do I like with breakfast now?
Right. I'll handle the playlist.
Can we leave the phones in the kitchen tonight?
I'm glad we made time this week.
See you on the couch.
Night, love you.`
].map(day=>day.split("\n"));

export const microMessages=days.flat();
export function microClock(i:number) {
  const minute=390+Math.round(i%50*950/49);
  return {day:Math.floor(i/50)+1,time:String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0")};
}

// One fixed, authenticated staging experiment. Per-turn billing keys prevent paid replays.
export async function microBatch(start:number,history:string[]) {
  if(!Number.isInteger(start)||start<0||start>=100||!Array.isArray(history)||history.length!==start||
    history.some(x=>typeof x!=="string"||x.length>2000)) return new Response(null,{status:400});
  const route=(await selections()).direct;
  const rows=[];
  for(let i=start;i<Math.min(start+8,100);i++){
    const {day,time}=microClock(i);
    const message=microMessages[i];
    const evidence=microMessages.slice(0,i).flatMap((s,k)=>/^(I prefer|My favorite|My Tuesday shift|Quiet before coffee)/.test(s)?
      [{character_id:"erika" as const,source_type:"direct" as const,source_key:String(k),fingerprint:"recollection",recollection:s}]:[]).reverse();
    const memories=rankCharacterMemories(evidence,"erika",message,3);
    const scene=time<"08:00"?"before work":time<"14:00"?"on a cafe shift":"off shift";
    const date=day===1?"2026-12-10":"2026-12-11";
    const grounding=directGrounding(new Date(date+"T"+time+":00-08:00"),
      [{state:"scheduled",starts_at:date+"T08:00:00-08:00",ends_at:date+"T14:00:00-08:00"}],
      microMessages.slice(0,i).reverse().map(text=>({text})),[{text:message}],message);
    const turns:Turn[]=[{role:"system",content:[defaultProfile.identity,textingStyle,chatCharacterStyle.Erika,
      (day===1?"Thursday":"Friday")+" "+time+" in Portland, "+scene+". Text only. No photograph has been sent.",
      "Relevant previous statements: "+JSON.stringify(memories),grounding].join("\n")}];
    for(let k=Math.max(0,i-10);k<i;k++)turns.push({role:"user",content:microMessages[k]},{role:"assistant",content:history[k]});
    turns.push({role:"user",content:message});
    try {
      const {content,usage,upstreamProviderMs,model}=await generateTextWithUsage("direct",turns,120,20000,route,"micro-live-2d-v1:"+i);
      history.push(content);
      rows.push({i,day,time,message,reply:content,usage,upstreamProviderMs,model});
    } catch(e) {
      return Response.json({rows,stopped:i,error:e instanceof Error?e.message:"text failure"});
    }
  }
  return Response.json({rows});
}
