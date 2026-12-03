import assert from "node:assert/strict";
import {test} from "node:test";
import {socialShiftReply} from "../lib/social-shift-gate.ts";

test("Bella and Mia observe Portland work boundaries",async()=>{
  const ask=(speaker,time)=>socialShiftReply(speaker,"group","Are you working now?",[],new Date(time));
  assert.match(await ask("Bella","2026-12-01T18:59:00Z"),/start at 11/);
  assert.match(await ask("Bella","2026-12-01T19:00:00Z"),/jewelry store now/);
  assert.match(await ask("Bella","2026-12-02T01:00:00Z"),/ended at 5/);
  assert.match(await ask("Mia","2026-12-05T17:59:00Z"),/start at 10/);
  assert.match(await ask("Mia","2026-12-05T18:00:00Z"),/at work now/);
  assert.match(await ask("Mia","2026-12-06T00:00:00Z"),/finished at 4/);
  assert.match(await ask("Mia","2026-12-07T18:00:00Z"),/classes today/);
});
