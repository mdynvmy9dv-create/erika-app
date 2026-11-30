import assert from "node:assert/strict";
import {test} from "node:test";
import {socialReplyProgress} from "../lib/social-reply-progress.ts";

test("message progress distinguishes future scheduling, real work and intentional silence",()=>{
  const now=Date.parse("2026-11-30T20:00:00Z");
  assert.equal(socialReplyProgress({status:"pending",reply_due_at:"2026-11-30T20:05:00Z"},now),"scheduled");
  assert.equal(socialReplyProgress({status:"pending",reply_working_at:"2026-11-30T19:59:30Z"},now),"typing");
  assert.equal(socialReplyProgress({status:"pending",reply_working_at:"2026-11-30T19:55:00Z"},now),"queued");
  assert.equal(socialReplyProgress({status:"silent"},now),"silent");
  assert.equal(socialReplyProgress({status:"failed"},now),"failed");
});
