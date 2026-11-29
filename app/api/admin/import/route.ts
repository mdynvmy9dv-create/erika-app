import {requireOwner} from "@/lib/owner-auth";
import {parseKindroidImport} from "@/lib/kindroid-import";
import {companionDb, companionRpc} from "@/lib/companion-storage";

export async function GET(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  try {
    const records = await companionDb("erika_kindroid_source_records?select=kind,body,original_timestamp,occurred_at,imported_at&order=occurred_at.desc.nullslast,imported_at.desc,fingerprint&limit=50");
    return Response.json({ records }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Source archive unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const denied = requireOwner(request);
  if (denied) return denied;
  if (Number(request.headers.get("content-length")) > 2_000_000) return Response.json({error:"Import batch is too large."},{status:413});
  let batch;
  let commit = false;
  try {
    const raw = await request.text();
    if (raw.length > 1_500_000) return Response.json({error:"Import batch is too large."},{status:413});
    const data = JSON.parse(raw);
    batch = parseKindroidImport(data);
    commit = data.commit === true;
  } catch (error) {
    return Response.json({error:error instanceof SyntaxError ? "Invalid JSON." : error instanceof Error ? error.message : "Invalid import."},{status:400});
  }
  if (!commit) return Response.json({ messages: batch.messages.length, memories: batch.memories.length, records: batch.records.length });
  let inserted = 0;
  try {
    for (let start = 0; start < batch.messages.length; start += 10) {
      const saved = await Promise.all(batch.messages.slice(start, start+10).map(message =>
        companionRpc<boolean>("erika_append_message", {
          body:message.text, media:null, sent_at:message.timestamp, import_key:message.key, message_role:message.role, origin:"kindroid",
        })
      ));
      inserted += saved.filter(Boolean).length;
    }
    const added = batch.memories.length ? await companionDb<unknown[]>("erika_imported_memories?on_conflict=fingerprint", {
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify(batch.memories),
    }) : [];
    const records = batch.records.length ? await companionDb<unknown[]>("erika_kindroid_source_records?on_conflict=fingerprint", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify(batch.records),
    }) : [];
    return Response.json({ insertedMessages: inserted, insertedMemories: added.length, insertedRecords: records.length });
  } catch {
    return Response.json({error:"The import stopped partway through. Retry the same file to resume safely."},{status:503});
  }
}
