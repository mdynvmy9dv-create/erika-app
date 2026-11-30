import assert from "node:assert/strict";
import { activeCharacterPhoto, photoCharacters } from "../lib/character-photo-identity.ts";

assert.equal(process.env.VERCEL_ENV, "preview");
assert.equal(new URL(process.env.SUPABASE_URL).origin, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
const token = process.env.REPLICATE_API_TOKEN?.trim();
assert.ok(token && /^r8_[A-Za-z0-9]+$/.test(token), "Missing staging Replicate access");
const headers = { Authorization: "Bearer " + token };

for (const character of photoCharacters) {
  const config = await activeCharacterPhoto(character);
  assert.ok(config, "Missing approved identity for " + character);
  const response = await fetch("https://api.replicate.com/v1/models/" + config.model + "/versions/" + config.version, {
    headers, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200, "Replicate could not verify the approved " + character + " version");
  await response.body?.cancel();
}
console.log("All three approved staging Replicate model versions verified.");
