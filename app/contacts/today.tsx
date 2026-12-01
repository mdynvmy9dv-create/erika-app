import Link from "next/link";
import {readToday} from "@/lib/today-summary";
import {ScreenHeader} from "../messenger-ui";

const clock=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",minute:"2-digit"});
const status=(state:string)=>state==="completed" ? "Completed" : state==="current" ? "In progress" : "Scheduled";

export default async function Today() {
  const cards=await readToday().catch(()=>null);
  return <main className="chat-shell user-surface grouped-screen">
    <ScreenHeader large title="Today" back={{href:"/contacts",label:"Back to contacts"}}/>
    <div className="chat-scroll space-y-3">
      {!cards && <p role="status">Today’s summary is temporarily unavailable.</p>}
      {cards?.map(card=>{
        const name=card.character[0].toUpperCase()+card.character.slice(1);
        return <section key={card.character} className="ios-group space-y-2" aria-label={name}>
          <h2 className="text-xl font-semibold">{name}</h2>
          <p>{[card.place,card.activity].filter(Boolean).join(" · ") || "No current activity recorded"}</p>
          {card.mood && <p className="text-sm text-[var(--hint)]">Mood · {card.mood}</p>}
          {card.shifts.map(shift=><p key={shift.starts_at}>
            {clock.format(new Date(shift.starts_at))}–{clock.format(new Date(shift.ends_at))} · {shift.job_title} at {shift.workplace} · {status(shift.state)}
          </p>)}
          {card.plans.map((plan,index)=><p key={plan.starts_at+index}>
            {clock.format(new Date(plan.starts_at))} · {plan.title} · {status(plan.state)}
          </p>)}
          {card.milestone && <p>{card.milestone}</p>}
          {card.recentPayday && <p>Weekly pay received · {card.recentPayday}</p>}
          <Link className="glass-button" href={"/threads?chat="+card.character}>Message {name}</Link>
        </section>;
      })}
    </div>
  </main>;
}
