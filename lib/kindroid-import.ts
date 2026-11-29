import { createHash } from "node:crypto";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const normalize = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ");
const usable = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= limit;

const sourceKinds = ["backstory", "relationship", "directive", "journal", "other"];
const timestampWithZone = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  Number.isFinite(Date.parse(value));

export function parseKindroidImport(input: unknown) {
  if (!input || typeof input !== "object") throw Error("Use a JSON object containing messages, memories or records.");
  const { messages = [], memories = [], records = [] } = input as {messages?: unknown; memories?: unknown; records?: unknown};
  if (!Array.isArray(messages) || !Array.isArray(memories) || !Array.isArray(records) ||
      messages.length + memories.length + records.length === 0 || messages.length > 250 || memories.length > 100 || records.length > 100) {
    throw Error("Each batch can contain up to 250 messages 100 memories and 100 source records.");
  }
  const chat = new Map<string, { key: string; role: string; text: string; timestamp: string }>();
  for (const [index, row] of messages.entries()) {
    if (!row || !["user", "assistant"].includes(row.role) || !usable(row.text, 16000) ||
        !timestampWithZone(row.timestamp)) throw Error("Invalid role, text or timestamp in message " + (index + 1) + ".");
    const timestamp = new Date(row.timestamp).toISOString();
    const key = "kindroid:" + hash(JSON.stringify([row.role, timestamp, normalize(row.text)]));
    chat.set(key, { key, role: row.role, text: row.text, timestamp });
  }
  const facts = new Map<string, { fingerprint: string; memory: string }>();
  for (const [index, memory] of memories.entries()) {
    if (!usable(memory, 4000)) throw Error("Invalid memory " + (index + 1) + ".");
    const fingerprint = hash(normalize(memory).toLowerCase());
    facts.set(fingerprint, { fingerprint, memory });
  }
  const source = new Map<string, {
    fingerprint: string; kind: string; body: string; original_timestamp: string | null; occurred_at: string | null;
  }>();
  for (const [index, row] of records.entries()) {
    if (!row || !sourceKinds.includes(row.kind) || !usable(row.text, 16000) ||
        (row.timestamp != null && !timestampWithZone(row.timestamp))) {
      throw Error("Invalid kind, text or timestamp in source record " + (index + 1) + ".");
    }
    const occurred_at = row.timestamp == null ? null : new Date(row.timestamp).toISOString();
    const fingerprint = hash(JSON.stringify([row.kind, occurred_at, normalize(row.text)]));
    if (!source.has(fingerprint)) {
      source.set(fingerprint, { fingerprint, kind: row.kind, body: row.text, original_timestamp: row.timestamp ?? null, occurred_at });
    }
  }
  return { records: [...source.values()], messages: [...chat.values()], memories: [...facts.values()] };
}
