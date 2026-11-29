import assert from "node:assert/strict";
import {test} from "node:test";
import {currentSocialRoutine,socialRoutines} from "../lib/social-routines.ts";
import {socialReplyDelay} from "../lib/reply-timing.ts";
import {textReviewCases,textReviewPrompt} from "../lib/staging-text-review.ts";

test("four weeks of projected schedules keep off-hours home and agree with availability",()=>{
  const start=Date.parse("2026-11-01T12:00:00Z");
  for(let day=0;day<28;day++) {
    const date=new Date(start+day*86_400_000).toISOString().slice(0,10);
    for(const who of ["Bella","Mia"]) {
      const planned=socialRoutines(date)[who];
      const overnight=currentSocialRoutine(who,date,2);
      assert.equal(overnight.activity,"Sleeping");
      assert.equal(overnight.location,"Bella and Mia’s apartment");
      assert.equal(currentSocialRoutine(who,date,20).busy,false);
      const midpoint=currentSocialRoutine(who,date,12);
      assert.equal(midpoint.location,planned.location);
      assert.equal(midpoint.outfit,planned.outfit);
      assert.equal(socialReplyDelay(who,"hey",new Date(date+"T20:00:00Z"),false,()=>0)>15000,planned.busy);
    }
  }
});

test("scheduler text review only accepts the fixed, private-data-free fixtures",()=>{
  assert.equal(textReviewPrompt("constructor"),undefined);
  assert.equal(textReviewPrompt("arbitrary prompt"),undefined);
  for(const id of Object.keys(textReviewCases)) {
    assert.equal(textReviewPrompt(id).length,2);
  }
});
