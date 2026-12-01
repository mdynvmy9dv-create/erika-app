import assert from "node:assert/strict";
import {test} from "node:test";
import {liveReplyDueAt,socialAvailability} from "../lib/reply-timing.ts";

test("routine availability can steer participation without delaying an incoming reply",()=>{
  const midday=new Date("2026-11-28T20:00:00Z");
  const midnight=new Date("2026-11-29T08:00:00Z");
  assert.equal(socialAvailability("Bella",midday).working,true);
  assert.equal(socialAvailability("Bella",midnight).overnight,true);
  for (const date of [midday,midnight]) {
    assert.equal(liveReplyDueAt(date),date.toISOString());
  }
});
