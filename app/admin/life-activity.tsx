"use client";
import { useEffect, useState } from "react";
import type { LifeAttempt, LifeEvent } from "@/lib/life-engine";

export default function LifeActivity({diagnostics=false}:{diagnostics?:boolean}) {
  const [events, setEvents] = useState<LifeEvent[]>();
  const [attempts, setAttempts] = useState<LifeAttempt[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/life", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error("Could not load activity");
        const data = await response.json();
        setEvents(data.events);
        setAttempts(data.attempts);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  return <section className="mt-10">
    <h2 className="text-2xl font-semibold">{diagnostics ? "Worker runs" : "Erika’s activity"}</h2>
    {failed && <p role="status">Activity couldn’t be loaded.</p>}
    {!failed && !events && <p role="status">Loading activity…</p>}
    {!diagnostics && events?.length === 0 && <p>No activity yet.</p>}
    {diagnostics && events && !attempts.length && <p>No recent worker runs.</p>}
    {diagnostics && attempts.length > 0 && <details className="mt-3 text-sm">
      <summary className="cursor-pointer">Recent worker runs</summary>
      <ul className="my-2 space-y-1">
        {attempts.map(run => <li key={run.day + run.task}>
          {run.day} · {run.task} · {run.status} · {run.attempts} of 2 attempts
        </li>)}
      </ul>
    </details>}
    {!diagnostics && events?.map(({ day, task, content, created_at }) => <article key={day + task} className="border-b border-neutral-700 py-4">
      <p className="text-sm text-neutral-400">{created_at ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(new Date(created_at)) : day}</p>
      {"activity" in content && <>
        <h3 className="font-semibold">{content.activity}</h3>
        <p>Mood {content.mood} · Energy {content.energy}</p>
        <p>Next plan · {content.nextPlan}</p>
        {content.routines && <ul className="mt-3 space-y-2">
          {Object.entries(content.routines).map(([name, routine]) => <li key={name}>
            <strong>{name}</strong> · {routine.activity} · {routine.location}
            <p className="text-sm text-neutral-300">{routine.outfit} · {routine.busy ? "Busy" : "Available"}</p>
          </li>)}
        </ul>}
      </>}
      {"turns" in content && <>
        <h3 className="font-semibold">{content.topic}</h3>
        <ul className="my-2 space-y-1">
          {content.turns.map(({ speaker, text }, i) => <li key={i}><strong>{speaker}</strong> · {text}</li>)}
        </ul>
        <p>{content.outcome}</p>
      </>}
      {"fact" in content && <>
        <h3 className="font-semibold">Saved memory</h3>
        <p>{content.fact}</p>
        {content.preference && <div className="mt-2 text-sm text-neutral-300">
          <p>Emerging preference · {content.preference.subject} ({content.preference.tendency})</p>
          <p>{content.preference.evidence}</p>
        </div>}
      </>}
    </article>)}
  </section>;
}
