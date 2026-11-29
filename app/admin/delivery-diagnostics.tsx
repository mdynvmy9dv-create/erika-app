"use client";
import {useEffect,useState} from "react";
import Link from "next/link";

type Snapshot={
  routes:Record<string,{provider:string;model:string}>;
  photos:{id:string;thread:string;status:string;failure_code:string|null;created_at:string}[];
  text:{thread:string;status:string;created_at:string;reply_due_at:string|null}[];
  allowance:number|null;reserved:number;reviewReserved:number;billedText:number;xaiConfigured:boolean;pushRegistered:boolean|null;
};
const explanation:Record<string,string>={
  storage:"The image rendered but could not be saved. Retry the existing result in the chat.",
  budget:"The monthly allowance cannot cover this request.",
  submission_uncertain:"The provider may have accepted the request. A new submission could charge twice.",
  provider_rejected:"The provider rejected the request.",
  provider_failed:"The provider could not complete the image.",
  expired:"The request or the provider result expired.",
  unavailable:"The photo could not be started. Open the chat for available recovery options.",
};
const dollars=(cents:number)=>"$"+(cents/100).toFixed(2);
const link=(thread:string)=>thread==="erika" ? "/" : "/threads?chat="+encodeURIComponent(thread);

export default function DeliveryDiagnostics() {
  const [data,setData]=useState<Snapshot>();
  const [error,setError]=useState(false);
  async function refresh() {
    try {
      const response=await fetch("/api/admin/diagnostics",{cache:"no-store"});
      if (!response.ok) throw Error();
      setData(await response.json());
      setError(false);
    } catch {setError(true);}
  }
  useEffect(()=>{void refresh();},[]);
  return <section className="mt-7 space-y-3 text-sm">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-lg font-semibold">Delivery and provider status</h2>
      <button className="text-[var(--accent)] underline" type="button" onClick={()=>void refresh()}>Refresh</button>
    </div>
    {error && <p role="status">Couldn’t load delivery diagnostics.</p>}
    {!error && !data && <p role="status">Loading delivery diagnostics…</p>}
    {data && <>
      <div className="settings-group p-3">
        <p>Used or held this month {dollars(data.reserved)}{data.allowance!==null ? " of "+dollars(data.allowance) : ""}. Text review {dollars(data.reviewReserved)}.</p>
        <p className="text-[var(--hint)]">Confirmed Grok charges this month {"$"+(data.billedText/100).toFixed(4)}. Unconfirmed requests keep their hold.</p>
        <p className="mt-2">Push {data.pushRegistered===null ? "status unavailable" : data.pushRegistered ? "device registered" : "no device registered"}</p>
        <p className="capitalize">{Object.entries(data.routes).map(([task,route])=>task+" · "+route.model).join(" · ")}</p>
      </div>
      <details><summary>Recent unresolved photos ({data.photos.length})</summary>
        <ul className="space-y-2 py-2">{data.photos.map(job=><li key={job.id}>
          <Link className="capitalize text-[var(--accent)] underline" href={link(job.thread)}>{job.thread} chat</Link>
          <span> · {job.status}</span>
          {job.failure_code && <p>{explanation[job.failure_code] ?? "Open the chat for details."}</p>}
        </li>)}</ul>
      </details>
      <details><summary>Recent delayed or failed replies ({data.text.length})</summary>
        <ul className="space-y-2 py-2">{data.text.map(job=><li key={job.thread+job.created_at}>
          <span className="capitalize">{job.thread}</span> · {job.status}
          {job.status==="pending" && job.reply_due_at && <> · due {new Date(job.reply_due_at).toLocaleString()}</>}
        </li>)}</ul>
      </details>
    </>}
  </section>;
}
