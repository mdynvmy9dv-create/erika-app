import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";

const database = new URL(process.env.SUPABASE_URL);
assert.equal(database.origin, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
assert.ok(process.env.SUPABASE_SECRET_KEY?.startsWith("sb_secret_"));
assert.ok(process.env.OPENAI_API_KEY);

const storedSettings = await fetch(new URL("/rest/v1/erika_model_routes?select=task", database), {
  headers: { apikey: process.env.SUPABASE_SECRET_KEY },
  signal: AbortSignal.timeout(15000),
});
assert.equal(storedSettings.status, 200, "Staging Data API rejected the configured key");
const configuredTasks = new Set((await storedSettings.json()).map(row => row.task));

const password = randomBytes(32).toString("hex");
const secret = randomBytes(32).toString("hex");
const base = "http://127.0.0.1:3147";
const session = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3147"], {
  env: { ...process.env, ERIKA_OWNER_PASSWORD: password, CRON_SECRET: secret, ERIKA_LIFE_ENABLED: "true" },
  stdio: "ignore",
});
const headers = { Authorization: "Basic " + Buffer.from("erika:" + password).toString("base64"), "Content-Type": "application/json" };
const model = "gpt-4o-mini";
const tasks = ["direct", "background", "social", "memory"];
async function json(path, options) {
  const response = await fetch(base + path, { headers, signal: AbortSignal.timeout(200000), ...options });
  assert.equal(response.status, 200, path + " returned HTTP " + response.status);
  return response.json();
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 50 && !ready; attempt++) {
    try { ready = (await fetch(base, { headers })).ok; }
    catch { await new Promise(resolve => setTimeout(resolve, 200)); }
  }
  assert.ok(ready, "Staging build server did not start");
  assert.equal((await fetch(base + "/api/admin/models")).status, 401);
  assert.equal((await fetch(base + "/api/life/tick")).status, 401);
  for (const task of tasks.filter(task => !configuredTasks.has(task))) {
    await json("/api/admin/models", { method: "PUT", body: JSON.stringify({ task, provider: "openai", model }) });
  }
  const saved = await json("/api/admin/models");
  for (const task of tasks.filter(task => !configuredTasks.has(task))) {
    assert.deepEqual(saved.routes[task], { provider: "openai", model });
  }
  const rows = await fetch(new URL("/rest/v1/erika_model_routes?select=task", database), {
    headers: { apikey: process.env.SUPABASE_SECRET_KEY },
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(rows.status, 200);
  assert.equal((await rows.json()).length, tasks.length);
  console.log("STAGING DASHBOARD AND DATABASE PASS");
  const reply = await json("/api/chat", { method: "POST", body: JSON.stringify({ message: "Staging check. What is one thing you plan to do today?" }) });
  assert.equal(reply.type, "text");
  assert.ok(reply.message.trim());
  console.log("LIVE DIRECT MODEL PASS");
  const tickOptions = { headers: { Authorization: "Bearer " + secret } };
  const run = await json("/api/life/tick", tickOptions);
  if (run.status === "quiet_hours") {
    console.log("LIVE WORKER CHECK DEFERRED DURING PORTLAND QUIET HOURS");
  } else {
  assert.equal(run.status, "done");
  assert.equal((await json("/api/life/tick", tickOptions)).status, "done");
  console.log("LIVE BACKGROUND SOCIAL AND MEMORY PASS");
  }
} finally {
  if (session.exitCode === null) {
    session.kill();
    await once(session, "exit");
  }
}
