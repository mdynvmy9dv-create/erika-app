"use client";

import { useState } from "react";

type SourceRecord = {
  kind: string;
  body: string;
  original_timestamp: string | null;
};

export default function KindroidArchive() {
  const [batch, setBatch] = useState<object>();
  const [records, setRecords] = useState<SourceRecord[]>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(payload: object, commit: boolean) {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, commit }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (commit) {
        setBatch(undefined);
        setRecords(undefined);
        setStatus(`Imported ${data.insertedMessages} messages, ${data.insertedMemories} memories and ${data.insertedRecords} source records.`);
      } else {
        setBatch(payload);
        setStatus(`Batch contains ${data.messages} messages, ${data.memories} memories and ${data.records} source records.`);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Import unavailable.");
    } finally {
      setBusy(false);
    }
  }

  async function loadArchive() {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/admin/import", { cache: "no-store" });
      if (!response.ok) throw Error("Archive unavailable.");
      setRecords((await response.json()).records);
    } catch {
      setStatus("Archive unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mt-10 space-y-3">
    <h2 className="text-2xl font-semibold">Kindroid migration</h2>
    <label className="block">
      Preview a prepared JSON batch
      <input className="mt-2 block max-w-full" type="file" accept=".json,application/json" disabled={busy}
        onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setBatch(undefined);
          if (file.size > 2_000_000) {
            setStatus("Import batch is too large.");
            return;
          }
          try {
            const payload = JSON.parse(await file.text());
            if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw Error();
            await submit(payload, false);
          } catch {
            setStatus("Choose a valid JSON batch.");
          }
        }} />
    </label>
    <div className="flex flex-wrap gap-3">
      {batch && <button type="button" className="rounded-lg border px-3 py-2" disabled={busy}
        onClick={() => void submit(batch, true)}>Import this batch</button>}
      <button type="button" className="rounded-lg border px-3 py-2" disabled={busy}
        onClick={() => void loadArchive()}>View latest source records</button>
    </div>
    {status && <p role="status">{status}</p>}
    {records?.length === 0 && <p>No source records have been imported.</p>}
    {records?.map((record, index) => <details key={index} className="border-b border-neutral-700 py-2">
      <summary className="cursor-pointer capitalize">{record.kind}{record.original_timestamp && ` · ${record.original_timestamp}`}</summary>
      <p className="mt-2 whitespace-pre-wrap break-words">{record.body}</p>
    </details>)}
  </section>;
}
