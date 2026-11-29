"use client";

import {useEffect, useState} from "react";
import type {ClosetRow} from "@/lib/wardrobe-store";
import {occasions, slots, type Closet, type Item, type Wear} from "@/lib/wardrobe";

type Dashboard = ClosetRow & {history:{changed_at:string;outfit:Wear}[]};
const emptyItem = ():Item => ({
  id:crypto.randomUUID(), name:"", slot:"top", color:"", material:"", style:"",
  occasions:["casual"], weather:[], approved:true,
});
const fieldStyle = "block w-full rounded bg-neutral-800 p-2";
const button = "rounded border px-3 py-1";

function GarmentPreview({item}:{item:Item}) {
  const color = /^(black|white|navy|gray|brown|tan|olive|plum|pink|charcoal|cream|sand)\b/i.exec(item.color)?.[1].toLowerCase();
  const aliases:Record<string,string> = {charcoal:"#45454a",cream:"#eee2cb",sand:"#c4ad86"};
  const shape = item.slot === "bottom" ? "M8 6h32l2 36H28l-4-20-4 20H6z" :
    item.slot === "dress" ? "M15 5l9 5 9-5 7 37H8z" :
    item.slot === "shoes" ? "M6 19h14l6 8 15 4v9H5z" :
    item.slot === "accessory" ? "M10 17h28v24H10z M17 19v-8h14v8" :
    "M14 7l10 4 10-4 12 10-7 9-5-4v20H14V22l-5 4-7-9z";
  return <svg viewBox="0 0 48 48" width="54" height="54" aria-hidden="true" className="shrink-0 rounded bg-neutral-700 p-1">
    <path d={shape} fill={aliases[color ?? ""] ?? color ?? "#9ca3af"} stroke="#d4d4d8" />
  </svg>;
}

export default function WardrobeSettings() {
  const [row,setRow] = useState<Dashboard>();
  const [edit,setEdit] = useState<Item>();
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  async function load() {
    const res = await fetch("/api/admin/wardrobe",{cache:"no-store"});
    if (!res.ok) throw Error("Wardrobe unavailable.");
    const data = await res.json();
    if (!data) throw Error("Wardrobe unavailable.");
    setRow(data);
  }
  useEffect(()=>{void load().catch(()=>setStatus("Wardrobe unavailable."));},[]);
  async function save(catalog:Closet) {
    if (!row) return;
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/admin/wardrobe",{method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({revision:row.revision,catalog})});
      if (!res.ok) throw Error((await res.json()).error);
      setEdit(undefined);
      await load();
      setStatus("Wardrobe saved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to save wardrobe.");
    } finally {setBusy(false);}
  }
  function saveItem(item:Item) {
    if (!row) return;
    const existing = row.catalog.items.some(entry=>entry.id === item.id);
    const items = existing ? row.catalog.items.map(entry=>entry.id===item.id ? item : entry) : [...row.catalog.items,item];
    void save({...row.catalog,items});
  }

  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">Erika’s wardrobe</h2>
    {status && <p role="status">{status}</p>}
    {row && <>
      <p>{row.catalog.items.length} garments · {row.catalog.outfits.length} outfits</p>
      <p>Current outfit · {row.current_outfit?.description ?? "None selected yet"}</p>
      <p>Preferences · {row.catalog.preferences.join(", ") || "Still discovering"}</p>
      <button className={button} disabled={busy} onClick={()=>setEdit(emptyItem())}>Add garment</button>{" "}
      <button className={button} disabled={busy} onClick={()=>void load().catch(()=>setStatus("Reload failed."))}>Refresh</button>
      {edit && <form className="grid gap-2 rounded border p-3" onSubmit={event=>{event.preventDefault();saveItem(edit);}}>
        <label>Category<select className={fieldStyle} value={edit.slot} onChange={e=>setEdit({...edit,slot:e.target.value as Item["slot"]})}>
          {slots.map(slot=><option key={slot}>{slot}</option>)}
        </select></label>
        {(["name","color","material","style"] as const).map(field=><label className="capitalize" key={field}>{field}
          <input className={fieldStyle} required maxLength={120} value={edit[field]} onChange={e=>setEdit({...edit,[field]:e.target.value})}/>
        </label>)}
        <fieldset><legend>Occasions</legend>{occasions.map(value=><label className="mr-3" key={value}>
          <input type="checkbox" checked={edit.occasions.includes(value)} onChange={e=>setEdit({...edit,occasions:e.target.checked ? [...edit.occasions,value] : edit.occasions.filter(tag=>tag!==value)})}/> {value}
        </label>)}</fieldset>
        <fieldset><legend>Weather</legend>{["warm","cool","wet"].map(value=><label className="mr-3" key={value}>
          <input type="checkbox" checked={edit.weather.includes(value)} onChange={e=>setEdit({...edit,weather:e.target.checked ? [...edit.weather,value] : edit.weather.filter(tag=>tag!==value)})}/> {value}
        </label>)}</fieldset>
        <div><button className={button} disabled={busy}>Save garment</button>{" "}<button type="button" className={button} onClick={()=>setEdit(undefined)}>Cancel</button></div>
      </form>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={async event=>{
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        try {
          const res = await fetch("/api/admin/wardrobe",{method:"PUT",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({action:"change",occasion:form.get("occasion"),weather:form.get("weather")})});
          if (!res.ok) throw Error();
          const result = await res.json();
          await load();
          setStatus(result.outfit ? "Current outfit saved." : "No outfit fits these conditions.");
        } catch {setStatus("Unable to change outfit.");} finally {setBusy(false);}
      }}>
        <label>Occasion<select name="occasion" className={fieldStyle}>{occasions.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Weather<select name="weather" className={fieldStyle}><option value="">Any</option>{["warm","cool","wet"].map(value=><option key={value}>{value}</option>)}</select></label>
        <button className={button} disabled={busy}>Change outfit</button>
      </form>
      <details><summary>Garments and suggestions</summary>
        <ul className="space-y-2 py-2">{row.catalog.items.map(item=><li className="flex items-center gap-3" key={item.id}>
          <GarmentPreview item={item}/>
          <div>
            <p>{item.name}{item.approved ? "" : " · Awaiting approval"}</p>
            <button className="mr-2 underline" disabled={busy} onClick={()=>setEdit(item)}>Edit</button>
            <button className="mr-2 underline" disabled={busy} onClick={()=>saveItem({...item,approved:!item.approved})}>{item.approved ? "Mark pending" : "Approve"}</button>
            <button className="mr-2 underline" disabled={busy} onClick={()=>saveItem({...item,favorite:!item.favorite})}>{item.favorite ? "Remove favorite" : "Favorite"}</button>
            <button className="underline" disabled={busy} onClick={()=>{
              if (!window.confirm("Remove this garment and any saved outfit that contains it?")) return;
              void save({...row.catalog,items:row.catalog.items.filter(entry=>entry.id!==item.id),outfits:row.catalog.outfits.filter(outfit=>!outfit.items.includes(item.id))});
            }}>Remove</button>
          </div>
        </li>)}</ul>
      </details>
      <details><summary>Saved outfits</summary>
        {row.catalog.outfits.map(outfit=><p className="my-2" key={outfit.id}>{outfit.name}{" "}
          <button className="underline" disabled={busy} onClick={()=>void save({...row.catalog,outfits:row.catalog.outfits.map(entry=>entry.id===outfit.id ? {...entry,favorite:!entry.favorite} : entry)})}>{outfit.favorite ? "Remove favorite" : "Favorite"}</button>
        </p>)}
      </details>
      <details><summary>Recent outfit changes</summary>
        {row.history.map(entry=><p className="my-2" key={entry.changed_at}>{new Date(entry.changed_at).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})} · {entry.outfit.reason} · {entry.outfit.description}</p>)}
      </details>
    </>}
  </section>;
}
