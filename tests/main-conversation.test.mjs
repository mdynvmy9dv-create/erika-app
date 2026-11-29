import assert from "node:assert/strict";
import {test} from "node:test";
import {formatMainTranscript,mainTranscript} from "../lib/main-conversation.ts";

test("one chronological transcript serves text and voice without prompt leakage",()=>{
  const transcript=mainTranscript([
    {role:"user",text:"Can we still do the hike at 2?",source:"voice"},
    {role:"assistant",text:"Erika is standing in the bedroom. Camera lighting is warm."},
    {role:"assistant",text:"Yep, 2 works for me."},
    {role:"user",text:"Hike around 2?"},
    {role:"system",text:"Internal scene"},
  ]);
  assert.deepEqual(transcript.map(turn=>turn.role),["user","assistant","user"]);
  assert.equal(formatMainTranscript(transcript),"Alex: Hike around 2?\nErika: Yep, 2 works for me.\nAlex: Can we still do the hike at 2?");
});
