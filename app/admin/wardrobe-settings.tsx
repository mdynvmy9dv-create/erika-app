"use client";

import { useEffect, useState } from "react";
import type { ClosetRow } from "@/lib/wardrobe-store";
import { occasions } from "@/lib/wardrobe";

export default function WardrobeSettings() {
  const [row, setRow] = useState<ClosetRow>();
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [occasion, setOccasion] = useState("casual");
  const [weather, setWeather] = useState("");

  async function load() {
    try {
      const response = await fetch("/api/admin/wardrobe", {cache:"no-store"});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!data) throw Error();
      setRow(data);
      setDraft(JSON.stringify(data.catalog, null, 2));
    } catch {
      setNotice("Wardrobe unavailable.");
    }
  }
  useEffect(() => { void load(); }, []);

  async function update(change: boolean) {
    setBusy(true);
    setNotice("");
    try {
      const payload = change ? {action:"change", occasion, weather} : {revision:row?.revision, catalog:JSON.parse(draft)};
      const response = await fetch("/api/admin/wardrobe", {
        method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      if (change) {
        await load();
        setNotice(result.outfit ? "Current outfit saved." : "No approved outfit fits these conditions.");
      } else {
        setRow(result);
        setDraft(JSON.stringify(result.catalog, null, 2));
        setNotice("Wardrobe saved.");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Wardrobe update failed.");
    } finally {
      setBusy(false);
    }
  }

  function editRow(group: "items" | "outfits", id: string, field: "approved" | "favorite", value: boolean) {
    try {
      const catalog = JSON.parse(draft) as ClosetRow["catalog"];
      const entry = catalog[group].find(item => item.id === id);
      if (!entry) throw Error();
      Object.assign(entry, {[field]:value});
      setDraft(JSON.stringify(catalog, null, 2));
      setNotice("Unsaved catalog changes. Open Manage catalog to save.");
    } catch {
      setNotice("Correct the catalog before making further edits.");
    }
  }

  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">Erika’s wardrobe</h2>
    {row && <>
      <p>{row.catalog.items.length} garments · {row.catalog.outfits.length} outfits</p>
      <p>Current outfit · {row.current_outfit?.description ?? "None selected yet"}</p>
      <div className="flex flex-wrap gap-2">
        <label>Occasion <select className="bg-neutral-800 p-2" value={occasion} onChange={e=>setOccasion(e.target.value)}>
          {occasions.map(value=><option key={value}>{value}</option>)}
        </select></label>
        <label>Weather <select className="bg-neutral-800 p-2" value={weather} onChange={e=>setWeather(e.target.value)}>
          <option value="">Any</option><option>cool</option><option>warm</option><option>wet</option>
        </select></label>
        <button type="button" className="rounded border px-3" disabled={busy || draft !== JSON.stringify(row.catalog,null,2)} onClick={()=>void update(true)}>Change outfit</button>
      </div>
      <details>
        <summary className="cursor-pointer">Browse clothing and outfits</summary>
        <ul className="space-y-1 pt-2">{row.catalog.items.map(item=><li key={item.id}>
          {item.name} · {item.slot}{!item.approved && " · Pending"}{" "}
          <button type="button" className="underline" disabled={busy} onClick={()=>editRow("items",item.id,"approved",!item.approved)}>{item.approved ? "Mark pending" : "Approve"}</button>
        </li>)}</ul>
        <ul className="space-y-1 pt-3">{row.catalog.outfits.map(outfit=><li key={outfit.id}>
          {outfit.name}{outfit.favorite && " · Favorite"}{!outfit.approved && " · Pending"}{" "}
          <button type="button" className="underline" disabled={busy} onClick={()=>editRow("outfits",outfit.id,"favorite",!outfit.favorite)}>{outfit.favorite ? "Remove favorite" : "Favorite"}</button>{" "}
          <button type="button" className="underline" disabled={busy} onClick={()=>editRow("outfits",outfit.id,"approved",!outfit.approved)}>{outfit.approved ? "Mark pending" : "Approve"}</button>
        </li>)}</ul>
      </details>
      <details>
        <summary className="cursor-pointer">Manage catalog</summary>
        <label className="block">Clothing, outfits, approval, favorites and preferences
          <textarea className="mt-2 w-full bg-neutral-900 p-3 font-mono text-sm" rows={10} value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)} />
        </label>
        <button type="button" className="rounded border px-3 py-2" disabled={busy} onClick={()=>void update(false)}>Save catalog</button>
        <button type="button" className="ml-3 underline" disabled={busy} onClick={()=>void load()}>Reload saved catalog</button>
      </details>
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
