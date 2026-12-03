import assert from "node:assert/strict";
import {test} from "node:test";
import {shiftAnswer,shiftQuestion} from "../lib/direct-shift-gate.ts";

const shift={state:"scheduled",starts_at:"2026-12-03T16:00:00Z",ends_at:"2026-12-03T22:00:00Z"};
const reply=(clock,text,rows=[shift])=>shiftAnswer(text,new Date("2026-12-03T"+clock+"Z"),rows);
test("Portland start inclusive, end exclusive, with two immediate follow-ups",()=>{
  const history=[];
  for(const text of ["Are you working now?","So you haven’t started yet?","Are you sure?"]){
    const q=shiftQuestion(text,history);
    assert.ok(q);
    const answer=reply("16:07",q);
    assert.match(answer,/on shift now, 8:00 AM to 2:00 PM/);
    history.push({role:"user",content:text},{role:"assistant",content:answer});
  }
  assert.match(reply("15:45","your shift"),/off right now/);
  assert.match(reply("16:00","your shift"),/on shift/);
  assert.match(reply("22:00","your shift"),/ended at 2:00 PM/);
  assert.match(reply("22:15","your shift"),/ended at 2:00 PM/);
  assert.equal(shiftQuestion("What's for dinner?",history),null);
});
test("off day, named future day, missing next shift and a distant recorded shift",()=>{
  assert.match(reply("16:07","your shift",[]),/don’t have a shift/);
  assert.match(reply("16:07","working tomorrow?"),/don’t have a shift.*Fri, Dec 4/);
  assert.match(reply("16:07","next shift?"),/don’t have another/);
  const later={state:"scheduled",starts_at:"2026-12-09T19:00:00Z",ends_at:"2026-12-10T01:00:00Z"};
  assert.match(reply("16:07","your next shift?",[shift,later]),/Wed, Dec 9, 11:00 AM to 5:00 PM/);
  assert.match(reply("16:07","working Wednesday?",[later]),/scheduled 11:00 AM to 5:00 PM/);
});
