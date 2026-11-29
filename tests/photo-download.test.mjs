import assert from "node:assert/strict";
import {test} from "node:test";
import {downloadPhoto, maxPhotoBytes} from "../lib/photo-download.ts";

test("photo downloads accept only bounded images from the configured provider", async t => {
  let response = () => new Response(new Uint8Array([137,80,78,71,13,10,26,10]), {headers:{"content-type":"image/png"}});
  const fetch = t.mock.method(globalThis, "fetch", async () => response());
  await assert.rejects(downloadPhoto("https://replicate.delivery.example/image"), /unexpected/);
  assert.equal(fetch.mock.calls.length, 0);
  const url = "https://pbxt.replicate.delivery/sample";
  assert.equal((await downloadPhoto(url)).extension, "png");
  response = () => new Response(new Uint8Array([255,216,255]), {headers:{"content-type":"application/octet-stream"}});
  assert.equal((await downloadPhoto(url)).contentType, "image/jpeg");
  response = () => new Response("<svg/>", {headers:{"content-type":"image/svg+xml"}});
  await assert.rejects(downloadPhoto(url), /unsupported/);
  response = () => new Response("x", {headers:{"content-type":"image/png","content-length":String(maxPhotoBytes+1)}});
  await assert.rejects(downloadPhoto(url), /too large/);
});
