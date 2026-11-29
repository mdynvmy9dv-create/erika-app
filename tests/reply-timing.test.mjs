import assert from "node:assert/strict";
import {test} from "node:test";
import {socialReplyDelay} from "../lib/reply-timing.ts";

test("queued timing is sensitive to shift, engagement, complexity, and character",()=>{
  const midday=new Date("2026-11-28T20:00:00Z");
  const evening=new Date("2026-11-29T02:00:00Z");
  const short="hey";
  assert.ok(socialReplyDelay("Bella",short,midday,false,()=>0.5)>15000);
  assert.ok(socialReplyDelay("Bella",short,midday,true,()=>0.5)<10000);
  assert.ok(socialReplyDelay("Bella",short,evening,false,()=>0.5)<15000);
  assert.ok(socialReplyDelay("Bella","How was your afternoon? ".repeat(7),evening,false,()=>0.5)>socialReplyDelay("Bella",short,evening,false,()=>0.5));
  assert.notEqual(socialReplyDelay("Bella",short,evening,false,()=>0.5),socialReplyDelay("Mia",short,evening,false,()=>0.5));
});
