import assert from "node:assert/strict";
import {test} from "node:test";
import {continuityContextBytes,formatContinuity,replyAffect,withReplyContinuity} from "../lib/character-continuity.ts";

const observed_at="2026-12-01T18:00:00Z";
const signal={emotion:"hurt",coping:"seek_clarity",scope:"private",observed_at,source_type:"direct_reply"};
const packet={signals:[signal],beliefs:[]};
const minutes=n=>new Date(Date.parse(observed_at)+n*60000);

test("immediate reaction, mood and residue decay without writes or future events",()=>{
  const initial=JSON.parse(formatContinuity(packet,"private",minutes(1)));
  assert.equal(initial.reaction,"hurt");
  assert.equal(initial.mood,"hurt");
  assert.ok(initial.moodWeight<1);
  const later=JSON.parse(formatContinuity(packet,"private",minutes(50)));
  assert.equal(later.reaction,undefined);
  assert.ok(later.moodWeight<initial.moodWeight);
  const residue=JSON.parse(formatContinuity(packet,"private",minutes(181)));
  assert.equal(residue.mood,undefined);
  assert.equal(residue.residue,"hurt");
  assert.ok(residue.residueWeight<later.residueWeight);
  assert.equal(formatContinuity(packet,"private",minutes(1441)),"");
  assert.equal(formatContinuity(packet,"private",minutes(-1)),"");
  assert.equal(formatContinuity(packet,"group",minutes(1)),"");
});

test("coping only drifts across distinct observed days and excludes private evidence from group prompts",()=>{
  const data={signals:Array(6).fill(signal),beliefs:[]};
  assert.equal(formatContinuity(data,"private",minutes(1500)),"");
  data.signals.push(...[1,2].map(days=>({...signal,observed_at:minutes(days*1440).toISOString()})));
  assert.equal(JSON.parse(formatContinuity(data,"private",minutes(4500))).slightCopingTendency,"seek_clarity");
  assert.equal(formatContinuity(data,"group",minutes(4500)),"");
  assert.equal(formatContinuity(data,"private",minutes(60000)),"");
});

test("continuity stays within the existing prompt budget with no extra inference",()=>{
  const messages=[{role:"system",content:"Existing instructions"},{role:"user",content:"Hello"}];
  const notes=formatContinuity(packet,"private",minutes(1));
  const augmented=withReplyContinuity(messages,notes);
  assert.match(augmented[0].content,/Character continuity/);
  assert.ok(Buffer.byteLength(augmented[0].content)-Buffer.byteLength(messages[0].content)<=continuityContextBytes);
  assert.strictEqual(augmented[1],messages[1]);
  const almostFull=[messages[0],{role:"user",content:"é".repeat(6460)}];
  assert.strictEqual(withReplyContinuity(almostFull,notes),almostFull);
  assert.deepEqual(replyAffect('{"affect":{"reaction":"hurt","coping":"seek_clarity"}}'),{reaction:"hurt",coping:"seek_clarity"});
  assert.deepEqual(replyAffect('{"affect":{"reaction":"invented diagnosis","coping":"invented instruction"}}'),{reaction:null,coping:null});
});
