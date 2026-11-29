import assert from "node:assert/strict";
import { test } from "node:test";
import { supabaseAuthHeaders } from "../lib/supabase-server.ts";

test("opaque Supabase secrets use the API-key header and legacy JWTs preserve bearer authentication", () => {
  assert.deepEqual(supabaseAuthHeaders("sb_secret_fixture"), { apikey: "sb_secret_fixture" });
  assert.deepEqual(supabaseAuthHeaders("legacy-fixture"), {
    apikey: "legacy-fixture", Authorization: "Bearer legacy-fixture",
  });
});
