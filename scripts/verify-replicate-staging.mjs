import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { erikaPhotoPrediction } from "../lib/erika-photo.ts";
import { downloadPhoto } from "../lib/photo-download.ts";
import { activePhotoConfig } from "../lib/photo-model-config.ts";

assert.equal(process.env.VERCEL_ENV, "preview");
const project = new URL(process.env.SUPABASE_URL).origin;
assert.equal(project, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
const token = process.env.REPLICATE_API_TOKEN?.trim();
assert.ok(token && /^r8_[A-Za-z0-9]+$/.test(token), "Save just the Replicate token value");
assert.ok(process.env.SUPABASE_SECRET_KEY?.startsWith("sb_secret_"));
const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
const provider = "https://api.replicate.com/v1";
const config = await activePhotoConfig();
assert.equal(config.version,"61918d470edd391fed22c37a25de3698919239a9e9e13609549881ec932d4d00","Only the approved temporary revision may run this smoke test");
const version = await fetch(provider + "/models/" + config.model + "/versions/" + config.version, {
  headers, redirect: "error", signal: AbortSignal.timeout(15000),
});
console.log("PINNED REPLICATE VERSION HTTP", version.status);
assert.ok(version.ok, "Replicate could not verify the pinned model version");
const storage = project + "/storage/v1";
const key = { apikey: process.env.SUPABASE_SECRET_KEY };
const bucket = await fetch(storage + "/bucket/erika-photos", { headers:key });
assert.equal(bucket.status, 200);
assert.equal((await bucket.json()).public, false);

for (const ext of ["jpg","png","webp"]) {
  const name = "erika-staging-review-" + config.version.slice(0,8) + "." + ext;
  const existing = await fetch(storage + "/object/authenticated/erika-photos/" + name,{method:"HEAD",headers:key});
  if (existing.ok) {
    console.log("PRIVATE REVIEW PHOTO ALREADY EXISTS /api/photos/" + name);
    process.exit(0);
  }
}
const testInput = erikaPhotoPrediction("Photorealistic casual portrait of Erika in a dark crew-neck sweater, sitting next to a cafe window, soft daylight, fully clothed, natural candid photography.",config);
let prediction;
if (process.argv.includes("--recover")) {
  let page = provider + "/predictions";
  for (let index=0; page && index<3 && !prediction; index++) {
    const url = new URL(page);
    assert.equal(url.origin,"https://api.replicate.com");
    const response = await fetch(url,{headers,redirect:"error",signal:AbortSignal.timeout(15000)});
    assert.ok(response.ok,"Could not list existing Replicate predictions");
    const list = await response.json();
    prediction = list.results?.find(row => row.version===config.version && row.input?.prompt===testInput.input.prompt);
    page = list.next;
  }
  assert.ok(prediction,"The previous approved prediction was not found. No new prediction was started.");
  console.log("RECOVERED EXISTING REPLICATE PREDICTION");
} else {
  const start = await fetch(provider + "/predictions", {
    method: "POST", headers: { ...headers, Prefer: "wait=25", "Cancel-After": "2m" },
    body: JSON.stringify(testInput), redirect: "error", signal: AbortSignal.timeout(35000),
  });
  console.log("REPLICATE PREDICTION HTTP", start.status);
  assert.ok(start.ok, "Replicate rejected the test prediction");
  prediction = await start.json();
}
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
const filename = "erika-staging-review-" + config.version.slice(0,8) + "." + extension;
const upload = await fetch(storage + "/object/erika-photos/" + filename, {
  method: "POST", headers: {...key,"Content-Type":contentType,"x-upsert":"false"}, body:new Uint8Array(bytes),
});
assert.ok(upload.ok, "Private staging storage rejected the test image");
const stored = await fetch(storage + "/object/authenticated/erika-photos/" + filename,{headers:key});
assert.equal(stored.status,200);
assert.deepEqual(Buffer.from(await stored.arrayBuffer()), Buffer.from(bytes));
assert.equal((await fetch(storage + "/object/public/erika-photos/" + filename)).ok,false);
console.log("GENERATED PHOTO PRIVATE STORAGE PASS");
console.log("PRIVATE REVIEW PHOTO /api/photos/" + filename);
