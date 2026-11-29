import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { requireOwner } from "../lib/owner-auth.ts";

test("owner access fails closed and rejects cross-origin writes", (t) => {
  const password = randomBytes(32).toString("hex");
  const authorization = "Basic " + Buffer.from(`erika:${password}`).toString("base64");
  const url = "https://localhost/api/chat";
  const host = "erika.example";
  const origin = `https://${host}`;

  const originalPassword = process.env.ERIKA_OWNER_PASSWORD;
  t.after(() => {
    if (originalPassword === undefined) delete process.env.ERIKA_OWNER_PASSWORD;
    else process.env.ERIKA_OWNER_PASSWORD = originalPassword;
  });
  delete process.env.ERIKA_OWNER_PASSWORD;
  assert.equal(requireOwner(new Request(url)).status, 503);

  process.env.ERIKA_OWNER_PASSWORD = password;
  assert.equal(requireOwner(new Request(url)).status, 401);
  assert.equal(requireOwner(new Request(url, { headers: { authorization } })), undefined);

  const post = (requestOrigin, fetchSite) => new Request(url, {
    method: "POST",
    headers: { authorization, host, origin: requestOrigin, "sec-fetch-site": fetchSite },
  });
  assert.equal(requireOwner(post(origin, "same-origin")), undefined);
  assert.equal(requireOwner(post("https://other.example", "cross-site")).status, 403);
  assert.equal(requireOwner(post(origin, "same-site")).status, 403);
});
