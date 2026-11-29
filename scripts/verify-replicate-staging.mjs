import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { erikaPhotoPrediction, ERIKA_PHOTO_VERSION } from "../lib/erika-photo.ts";
import { downloadPhoto } from "../lib/photo-download.ts";

assert.equal(process.env.VERCEL_ENV, "preview");
const project = new URL(process.env.SUPABASE_URL).origin;
assert.equal(project, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
const token = process.env.REPLICATE_API_TOKEN?.trim();
assert.match(token ?? "", /^r8_[A-Za-z0-9]+$/, "Save just the Replicate token value");
assert.ok(process.env.SUPABASE_SECRET_KEY?.startsWith("sb_secret_"));
const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
const provider = "https://api.replicate.com/v1";
const version = await fetch(provider + "/models/mdynvmy9dv-create/erikafinal/versions/" + ERIKA_PHOTO_VERSION, {
  headers, redirect: "error", signal: AbortSignal.timeout(15000),
});
console.log("PINNED REPLICATE VERSION HTTP", version.status);
assert.ok(version.ok, "Replicate could not verify the pinned model version");
const storage = project + "/storage/v1";
const key = { apikey: process.env.SUPABASE_SECRET_KEY };
const bucket = await fetch(storage + "/bucket/erika-photos", { headers:key });
assert.equal(bucket.status, 200);
assert.equal((await bucket.json()).public, false);

const start = await fetch(provider + "/predictions", {
  method: "POST", headers: { ...headers, Prefer: "wait=25", "Cancel-After": "2m" },
  body: JSON.stringify(erikaPhotoPrediction("Photorealistic casual portrait of Erika in a dark crew-neck sweater, sitting next to a cafe window, soft daylight, fully clothed, natural candid photography.")),
  redirect: "error", signal: AbortSignal.timeout(35000),
});
console.log("REPLICATE PREDICTION HTTP", start.status);
assert.ok(start.ok, "Replicate rejected the test prediction");
let prediction = await start.json();
for (let poll=0; poll<42 && ["starting", "processing"].includes(prediction.status); poll++) {
  await sleep(2000);
  const progress = await fetch(provider + "/predictions/" + encodeURIComponent(prediction.id), {
    headers, redirect:"error", signal: AbortSignal.timeout(12000),
  });
  assert.ok(progress.ok, "Replicate prediction polling failed");
  prediction = await progress.json();
}
assert.equal(prediction.status, "succeeded", "Replicate did not complete the test prediction");
const output = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
const {bytes,contentType,extension} = await downloadPhoto(output);
console.log("LIVE PINNED REPLICATE PHOTO PASS");
const filename = "erika-staging-provider-check-" + randomUUID() + "." + extension;
const upload = await fetch(storage + "/object/erika-photos/" + filename, {
  method: "POST", headers: {...key,"Content-Type":contentType,"x-upsert":"false"}, body:new Uint8Array(bytes),
});
assert.ok(upload.ok, "Private staging storage rejected the test image");
try {
  const stored = await fetch(storage + "/object/authenticated/erika-photos/" + filename,{headers:key});
  assert.equal(stored.status,200);
  assert.deepEqual(Buffer.from(await stored.arrayBuffer()), bytes);
  assert.equal((await fetch(storage + "/object/public/erika-photos/" + filename)).ok,false);
  console.log("GENERATED PHOTO PRIVATE STORAGE PASS");
} finally {
  const cleanup=await fetch(storage + "/object/erika-photos", {
    method:"DELETE",headers:{...key,"Content-Type":"application/json"},body:JSON.stringify({prefixes:[filename]}),
  });
  assert.ok(cleanup.ok, "Staging test image cleanup failed");
}
