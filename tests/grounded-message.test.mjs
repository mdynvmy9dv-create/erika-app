import assert from "node:assert/strict";
import test from "node:test";
import {groundedMessage} from "../lib/grounded-message.ts";

test("the reply leaves invented transport and home access out of casual chat",()=>{
  assert.equal(groundedMessage("See you soon. Drive safe.","Long day. Finally headed home."),"See you soon.");
  assert.equal(groundedMessage("Door’s unlocked.","Finally headed home."),null);
  assert.equal(groundedMessage("That sounds rough. Traffic’s awful.","Long day."),"That sounds rough.");
  assert.equal(groundedMessage("Hope it’s a little easier from here.","Long day."),"Hope it’s a little easier from here.");
});
test("the reply can follow known circumstances and still rejects internal photo prose",()=>{
  assert.equal(groundedMessage("Drive safe.","I’m driving home now."),"Drive safe.");
  assert.equal(groundedMessage("Photo direction: try the mirror","Hey"),undefined);
});
