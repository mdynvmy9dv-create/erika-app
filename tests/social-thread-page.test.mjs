import assert from "node:assert/strict";
import test from "node:test";
import {socialThreadBoundary} from "../lib/social-thread-page.ts";

test("social history cursor handles equal timestamps without skipping rows",()=>{
  const createdAt="2026-11-30T21:25:13.123456+00:00";
  const id="c4df30a4-b509-4681-9abb-805225ee0e12";
  assert.equal(decodeURIComponent(socialThreadBoundary(createdAt+"|"+id)),
    "&or=(created_at.lt."+createdAt+",and(created_at.eq."+createdAt+",id.lt."+id+"))");
  for (const cursor of [createdAt,createdAt+"|"+id+"|extra",createdAt+"|all","bad|"+id]) {
    assert.equal(socialThreadBoundary(cursor),undefined);
  }
});
