"use client";
import { useEffect, useState } from "react";

type Settings = { proactive:boolean; photos:boolean; monthly_budget_cents:number; photo_reservation_cents:number };
export default function CompanionDelivery({mode}:{mode:"usage"|"import"}) {
  const [settings,setSettings]=useState<Settings>();
  const [reserved,setReserved]=useState(0);
  const [notice,setNotice]=useState("");
  const [file,setFile]=useState<File>();
  const [checked,setChecked]=useState<File>();
  const [importNotice,setImportNotice]=useState("");
  const [saving,setSaving]=useState(false);
  const [importing,setImporting]=useState(false);

  useEffect(()=>{
    if (mode!=="usage") return;
    fetch("/api/admin/delivery",{cache:"no-store"}).then(async response=>{
      if(!response.ok) throw Error();
      const data=await response.json();
      setSettings(data.settings);
      setReserved(data.reservedCents);
    }).catch(()=>setNotice("Couldn’t load delivery settings."));
  },[mode]);

  async function importFile(commit: boolean) {
    if(!file || file.size>1_500_000) { setImportNotice("Choose a JSON file under 1.5 MB."); return; }
    setImporting(true);
    try {
      const data=JSON.parse(await file.text());
      const response=await fetch("/api/admin/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,commit})});
      const result=await response.json();
      if(!response.ok) throw Error(result.error || "Import failed.");
      if(commit) {
        setChecked(undefined);
        setImportNotice(`Imported ${result.insertedMessages} new messages and ${result.insertedMemories} new memories.`);
      } else {
        setChecked(file);
        setImportNotice(`This batch contains ${result.messages} unique messages and ${result.memories} unique memories. Review the counts before importing.`);
      }
    } catch (error) { setImportNotice(error instanceof Error ? error.message : "Couldn’t read the file."); }
    finally {setImporting(false);}
  }
  return <div className="mt-10 grid gap-8">
    {mode==="usage" && <section>
      <h2 className="text-2xl font-semibold">Proactive messages and budget</h2>
      {settings && <form className="my-3 grid gap-3" onSubmit={async event=>{
        event.preventDefault();setSaving(true);
        try {
          const r=await fetch("/api/admin/delivery",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(settings)});
          setNotice(r.ok?"Delivery settings saved.":"Couldn’t save settings.");
        } catch {setNotice("Couldn’t save settings.");}
        finally {setSaving(false);}
      }}>
        <label><input type="checkbox" checked={settings.proactive} onChange={e=>setSettings({...settings,proactive:e.target.checked})}/> Let Erika send proactive messages</label>
        <label><input type="checkbox" checked={settings.photos} onChange={e=>setSettings({...settings,photos:e.target.checked})}/> Allow spontaneous photos</label>
        <label className="grid">Monthly background budget (cents)
          <input type="number" min={0} max={5000} required className="rounded bg-neutral-800 p-2" value={settings.monthly_budget_cents} onChange={e=>setSettings({...settings,monthly_budget_cents:e.target.valueAsNumber})}/></label>
        <label className="grid">Reserved per spontaneous photo (cents)
          <input type="number" min={1} max={500} required className="rounded bg-neutral-800 p-2" value={settings.photo_reservation_cents} onChange={e=>setSettings({...settings,photo_reservation_cents:e.target.valueAsNumber})}/></label>
        <p className="text-sm text-neutral-400">Reserved this month · {(reserved/100).toLocaleString("en-US",{style:"currency",currency:"USD"})}. This is an app allowance for automated usage; provider invoices can vary.</p>
        <div><button disabled={saving} className="rounded bg-white px-4 py-2 text-black">Save delivery settings</button></div>
      </form>}
      <p role="status">{notice}</p>
    </section>}
    {mode==="import" && <section>
      <h2 className="text-2xl font-semibold">Import Kindroid history</h2>
      <p className="my-2 text-sm text-neutral-300">Use normalized JSON with messages (role, text, timestamp) and memories (text strings). Importing the same records again keeps one copy.</p>
      <input type="file" accept=".json,application/json" disabled={importing} onChange={e=>{setFile(e.target.files?.[0]);setChecked(undefined);setImportNotice("");}}/>
      <div className="my-2 flex gap-3">
        <button type="button" disabled={!file || importing} onClick={()=>importFile(false)} className="rounded bg-neutral-700 px-3 py-2">Check file</button>
        {checked===file && checked && <button type="button" disabled={importing} onClick={()=>importFile(true)} className="rounded bg-white px-3 py-2 text-black">Import checked file</button>}
      </div>
      <p role="status">{importNotice}</p>
    </section>}
  </div>;
}
