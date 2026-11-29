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

test("owner browser sessions are signed and invalidated by password changes", async t => {
  const {createOwnerSession, requireOwner} = await import("../lib/owner-auth.ts");
  const previous = process.env.ERIKA_OWNER_PASSWORD;
  t.after(() => {
    if (previous === undefined) delete process.env.ERIKA_OWNER_PASSWORD;
    else process.env.ERIKA_OWNER_PASSWORD = previous;
  });
  const password = "fixture-password-with-32-characters";
  process.env.ERIKA_OWNER_PASSWORD = password;
  assert.equal(createOwnerSession("different", password), undefined);
  assert.equal(createOwnerSession("erika", "wrong"), undefined);
  const header = createOwnerSession("erika", password);
  assert.match(header, /Secure; HttpOnly; SameSite=Strict/);
  const cookie = header.split(";")[0];
  const request = (value) => new Request("https://preview.example/", { headers: { cookie: value } });
  assert.equal(requireOwner(request(cookie)), undefined);
  assert.equal(requireOwner(request(cookie + "a")).status, 401);
  process.env.ERIKA_OWNER_PASSWORD = password + "-rotated";
  assert.equal(requireOwner(request(cookie)).status, 401);
});
