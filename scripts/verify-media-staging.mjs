import assert from "node:assert/strict";
import { appearanceReviewPhotos } from "../lib/appearance-gallery.ts";
import { readPrivatePhoto } from "../lib/private-photo-store.ts";
import { supabaseAuthHeaders, supabaseServerKey } from "../lib/supabase-server.ts";

const project = new URL(process.env.SUPABASE_URL).origin;
assert.equal(project, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
const key = supabaseServerKey();
assert.ok(key, "Missing staging storage access");
const storage = project + "/storage/v1";
const bucket = await fetch(storage + "/bucket/erika-photos", {
  headers: supabaseAuthHeaders(key), redirect: "error", signal: AbortSignal.timeout(15000),
});
assert.equal(bucket.status, 200);
assert.equal((await bucket.json()).public, false);
for (const photo of appearanceReviewPhotos) {
  const original = await readPrivatePhoto(photo.name);
  assert.ok(original.bytes.byteLength > 0);
}
console.log("Existing appearance originals verified in private staging storage.");
