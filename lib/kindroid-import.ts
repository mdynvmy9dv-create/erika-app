import { createHash } from "node:crypto";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const normalize = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ");
const usable = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= limit;

export function parseKindroidImport(input: unknown) {
  if (!input || typeof input !== "object") throw Error("Use a JSON object containing messages or memories.");
  const { messages = [], memories = [] } = input as {messages?: unknown; memories?: unknown};
  if (!Array.isArray(messages) || !Array.isArray(memories) ||
      messages.length + memories.length === 0 || messages.length > 250 || memories.length > 100) {
    throw Error("Each batch can contain up to 250 messages and 100 memories.");
  }
  const chat = new Map<string, { key: string; role: string; text: string; timestamp: string }>();
  for (const [index, row] of messages.entries()) {
    if (!row || !["user", "assistant"].includes(row.role) || !usable(row.text, 16000) ||
        typeof row.timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(row.timestamp) ||
        !Number.isFinite(Date.parse(row.timestamp))) throw Error("Invalid role, text or timestamp in message " + (index + 1) + ".");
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
  return { messages: [...chat.values()], memories: [...facts.values()] };
}
