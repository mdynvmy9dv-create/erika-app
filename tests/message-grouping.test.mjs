import assert from "node:assert/strict";
import test from "node:test";
import {isSameMessageGroup} from "../lib/message-grouping.ts";

test("consecutive messages group only across a short, forward gap on the same local date",()=>{
  const first=new Date(2026,11,1,10,0);
  assert.equal(isSameMessageGroup(first.toISOString(),new Date(+first+300_000).toISOString()),true);
  assert.equal(isSameMessageGroup(first.toISOString(),new Date(+first+300_001).toISOString()),false);
  assert.equal(isSameMessageGroup(first.toISOString(),new Date(+first-1).toISOString()),false);
  assert.equal(isSameMessageGroup(new Date(2026,11,1,23,59).toISOString(),new Date(2026,11,2,0,1).toISOString()),false);
  assert.equal(isSameMessageGroup("invalid",first.toISOString()),false);
});
