import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";

const project = new URL(process.env.SUPABASE_URL).origin;
assert.equal(project, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
assert.ok(process.env.SUPABASE_SECRET_KEY?.startsWith("sb_secret_"));
const key = { apikey: process.env.SUPABASE_SECRET_KEY };
const bucket = process.env.ERIKA_PHOTO_BUCKET || "erika-photos";
assert.equal(bucket, "erika-photos");
const storage = project + "/storage/v1";
const bucketResponse = await fetch(storage + "/bucket/" + bucket, { headers: key });
if (bucketResponse.ok) {
  assert.equal((await bucketResponse.json()).public, false);
} else {
  assert.ok([400, 404].includes(bucketResponse.status));
  const create = await fetch(storage + "/bucket", {
    method: "POST", headers: { ...key, "Content-Type": "application/json" },
    body: JSON.stringify({ id: bucket, name: bucket, public: false, file_size_limit: 8388608, allowed_mime_types: ["image/jpeg", "image/png", "image/webp"] }),
  });
  if (!create.ok) assert.ok([400, 409].includes(create.status));
  const existing = await fetch(storage + "/bucket/" + bucket, { headers: key });
  assert.equal(existing.status, 200);
  assert.equal((await existing.json()).public, false);
}

const name = "erika-staging-check-" + randomUUID() + ".png";
const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=", "base64");
const password = randomBytes(32).toString("hex");
const headers = { authorization: "Basic " + Buffer.from("erika:" + password).toString("base64"), "content-type": "application/json" };
const origin = "http://127.0.0.1:3156";
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3156"], {
  env: { ...process.env, ERIKA_OWNER_PASSWORD: password }, stdio: "ignore",
});
let uploaded = false;
try {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(origin, { headers })).ok) break; }
    catch { await new Promise(resolve => setTimeout(resolve, 200)); }
  }
  const upload = await fetch(storage + "/object/" + bucket + "/" + name, {
    method: "POST", headers: { ...key, "Content-Type": "image/png", "x-upsert": "false" }, body: image,
  });
  assert.ok(upload.ok, "Storage upload HTTP " + upload.status);
  uploaded = true;
  assert.equal((await fetch(origin + "/api/photos/" + name)).status, 401);
  const photo = await fetch(origin + "/api/photos/" + name, { headers });
  assert.equal(photo.status, 200);
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), image);
  assert.ok(!(await fetch(storage + "/object/public/" + bucket + "/" + name)).ok);
  console.log("LIVE PRIVATE PHOTO STORAGE PASS");
  assert.equal((await fetch(origin + "/api/realtime", { method: "POST" })).status, 401);
  const request = await fetch(origin + "/api/realtime", { method: "POST", headers });
  assert.equal(request.status, 200, "Voice client secret HTTP " + request.status);
  assert.match(request.headers.get("cache-control") ?? "", /no-store/);
  assert.ok(typeof (await request.json()).value === "string");
  console.log("LIVE VOICE SESSION CREDENTIAL PASS");
  const speech = await fetch(origin + "/api/audio/speech", {
    method: "POST", headers, body: JSON.stringify({ text: "Erika staging audio check." }),
  });
  assert.equal(speech.status, 200, "Speech generation HTTP " + speech.status);
  const clip = await speech.arrayBuffer();
  assert.ok(clip.byteLength > 1024);
  console.log("LIVE SPEECH PLAYBACK PASS");
  const transcript = await fetch(origin + "/api/audio/transcribe", {
    method: "POST", headers: { ...headers, "Content-Type": "audio/mpeg" }, body: clip,
  });
  assert.equal(transcript.status, 200, "Transcription HTTP " + transcript.status);
  assert.match((await transcript.json()).text, /staging/i);
  console.log("LIVE VOICE DICTATION PASS");
  const profile = await fetch(origin + "/api/admin/profile", { headers });
  assert.equal(profile.status, 200);
  assert.ok((await profile.json()).identity.includes("Erika"));
  assert.equal((await fetch(origin + "/api/admin/profile")).status, 401);
  console.log("LIVE OWNER PROFILE DASHBOARD PASS");
} finally {
  if (child.exitCode === null) {
    child.kill();
    await once(child, "exit");
  }
  if (uploaded) {
    const cleanup = await fetch(storage + "/object/" + bucket, {
      method: "DELETE", headers: { ...key, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [name] }),
    });
    assert.ok(cleanup.ok, "Could not clean up the synthetic staging photo");
  }
}
