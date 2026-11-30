import assert from "node:assert/strict";
import { selections, tasks, validSelection } from "../lib/model-router.ts";

assert.equal(new URL(process.env.SUPABASE_URL).origin, "https://mvkpgxqpcwsrdiqywohk.supabase.co");
const routes = await selections();
for (const task of tasks) {
  assert.ok(validSelection(routes[task]), "Invalid staging model route: " + task);
}
console.log("Staging model routes verified. Conversation and scheduler fixtures run in the automated suite.");
