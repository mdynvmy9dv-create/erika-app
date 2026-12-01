"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {fictionalCategories,fictionalCharacters} from "@/lib/fictional-economy-model";

type Account = {character_id:string;balance_cents:number;monthly_limit_cents:number};
type Cost = {source_type:string;source_id:string;character_id:string;amount_cents:number;category:string};
type Entry = Pick<Cost,"character_id"|"category"> & {entry_id:string;kind:string;delta_cents:number;posted_at:string};
type World = {id:string;title:string;state:string;participants:string[];audience:string[]};
type Room = {id:string;activity:string;participants:string[];ended_at:string|null};
type Pay = {character_id:string;pending_cents:number;projected_cents:number;next_due:string|null};
type Dashboard = {pay:Pay[];accounts:Account[];entries:Entry[];quotes:Cost[];world:World[];rooms:Room[]};
const endpoint="/api/admin/economy";
const money=(cents:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
const name=(person:string)=>person.charAt(0).toUpperCase()+person.slice(1);

export default function FictionalEconomy() {
  const [data,setData]=useState<Dashboard>();
  const [person,setPerson]=useState("erika");
  const [source,setSource]=useState("");
  const [amount,setAmount]=useState("");
  const [category,setCategory]=useState("hangout");
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const pending=useRef<{key:string;id:string}|null>(null);

  async function refresh(signal?:AbortSignal) {
    const response=await fetch(endpoint,{cache:"no-store",signal});
    if(!response.ok) throw Error("Fictional finances could not load.");
    setData(await response.json());
  }
  useEffect(()=>{
    const abort=new AbortController();
    void refresh(abort.signal).catch(()=>{if(!abort.signal.aborted)setStatus("Fictional finances could not load.");});
    return ()=>abort.abort();
  },[]);

  const sources=[
    ...(data?.world ?? []).filter(item=>item.participants.includes(person)&&item.audience.includes(person))
      .map(item=>({key:"world:"+item.id,label:item.title+" · "+item.state})),
    ...(data?.rooms ?? []).filter(item=>item.participants.includes(person))
      .map(item=>({key:"room:"+item.id,label:item.activity+(item.ended_at ? " · Closed Room" : " · Active Room")})),
  ];
  const [origin,id]=source.split(":");
  const quote=data?.quotes.find(item=>item.character_id===person&&item.source_type===origin&&item.source_id===id);

  async function write(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !data) return;
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(amount)) {setStatus("Enter an amount with up to two decimal places.");return;}
    const cents=Math.round(Number(amount)*100);
    const input={action,person,cents,origin,source:id,category,confirmed};
    const key=JSON.stringify(input);
    if (pending.current?.key!==key) pending.current={key,id:crypto.randomUUID()};
    setBusy(true);
    setStatus("");
    try {
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...input,attempt:pending.current.id})});
      const result=await response.json();
      if(!response.ok) {setStatus(result.error ?? "Could not record this entry.");return;}
      pending.current=null;
      setConfirmed(false);
      setStatus(result.result==="already_posted" ? "Already recorded." : result.result==="saved" ? "Estimate saved." : "Ledger entry recorded.");
      await refresh().catch(()=>setStatus("Saved. Reload to see the updated ledger."));
    } catch {
      setStatus("Connection interrupted. Retry to check the same request.");
    } finally {setBusy(false);}
  }

  return <div className="space-y-4">
    <p>Simulated balances and spending only.</p>
    <section className="ios-group" aria-label="Character accounts">
      <h2>Accounts</h2>
      {data?.accounts.map(account=><div className="mb-2" key={account.character_id}><p>
        <strong>{name(account.character_id)}</strong> · {money(account.balance_cents)} balance · {money(account.monthly_limit_cents)} monthly limit
      </p>{data.pay.filter(row=>row.character_id===account.character_id).map(row=><p key={row.character_id} className="text-sm text-[var(--hint)]">
        Pending pay {money(row.pending_cents)}{row.next_due ? " · Next due "+row.next_due : ""} · Scheduled next 7 days {money(row.projected_cents)}
      </p>)}</div>)}
    </section>
    <form className="ios-group user-form grid gap-3" onSubmit={write}>
      <h2>Estimates and entries</h2>
      <label>Character<select value={person} onChange={event=>{setPerson(event.target.value);setSource("");setConfirmed(false);}}>
        {fictionalCharacters.map(character=><option key={character} value={character}>{name(character)}</option>)}
      </select></label>
      <label>Source<select value={source} onChange={event=>{setSource(event.target.value);setConfirmed(false);}}>
        <option value="">No source (allowance)</option>
        {sources.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
      </select></label>
      {source && <label>Category<select value={category} onChange={event=>{setCategory(event.target.value);setConfirmed(false);}}>
        {fictionalCategories.map(item=><option value={item} key={item}>{name(item)}</option>)}
      </select></label>}
      {quote && <p>Saved estimate {money(quote.amount_cents)} · {name(quote.category)}</p>}
      <label>Amount <input inputMode="decimal" maxLength={9} required value={amount}
        onChange={event=>{setAmount(event.target.value);setConfirmed(false);}}/></label>
      {source && <button className="glass-button" value="estimate" disabled={busy||!data}>Save estimate</button>}
      <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>
        {source ? " I confirm this fictional expense happened." : " Add this fictional allowance to the character’s balance."}
      </label>
      <button className="glass-primary" value={source ? "expense" : "allowance"}
        disabled={busy||!data||!confirmed||!!source&&(!quote||quote.category!==category)}>{source ? "Post expense" : "Add allowance"}</button>
    </form>
    {status && <p className="glass-status" role="status">{status}</p>}
    <section className="ios-group" aria-label="Recent ledger entries">
      <h2>Recent entries</h2>
      {data?.entries.map(entry=><p key={entry.entry_id}>
        {name(entry.character_id)} · {name(entry.category ?? entry.kind)} · {money(entry.delta_cents)} · <time dateTime={entry.posted_at}>
          {new Date(entry.posted_at).toLocaleDateString()}</time>
      </p>)}
    </section>
  </div>;
}
