import assert from "node:assert/strict";
import {test} from "node:test";
import {planCharacterOutreach} from "../lib/social-outreach.ts";
import {composeIsolatedLayers} from "../lib/masked-composition.ts";
import {parseSocialReply} from "../lib/social-threads.ts";
import {memoriesFromExplicitFact,rankCharacterMemories} from "../lib/character-memory.ts";

test("outreach follows Portland time and different characters have independent days",()=>{
  assert.deepEqual(planCharacterOutreach(new Date("2026-11-29T18:00Z")),[]);
  assert.equal(planCharacterOutreach(new Date("2026-11-30T01:30Z"))[0].character_id,"bella");
  assert.equal(planCharacterOutreach(new Date("2026-12-01T01:30Z"))[0].character_id,"mia");
  assert.deepEqual(planCharacterOutreach(new Date("2026-12-01T04:00Z")),[]);
});
test("explicit facts must quote their source and near-duplicate summaries consolidate within a character",()=>{
  const mention="My favorite color is navy.";
  const raw=JSON.stringify({reply:"I’ll remember that.",memory:{summary:"Alex prefers navy",evidence:mention}});
  const fact=parseSocialReply(raw,mention).memory;
  assert.equal(fact.summary,"Alex prefers navy");
  assert.equal(parseSocialReply(raw,"Hello there!").memory,undefined);
  const row={id:"a",thread:"bella",speaker:"Bella",message:mention,reply:"I’ll remember that.",status:"done"};
  const second={...row,id:"b"};
  const memories=[...memoriesFromExplicitFact(row,fact),...memoriesFromExplicitFact(second,{...fact,summary:"Alex prefers navy."})];
  assert.equal(rankCharacterMemories(memories,"bella","navy").length,1);
  assert.equal(rankCharacterMemories(memories,"mia","navy").length,0);
});
test("two and three subject composition preserves approved opaque pixels and rejects overlaps",()=>{
  const background=new Uint8Array(16).fill(255);
  const layer=(value,mask)=>({rgba:new Uint8Array(16).fill(value).map((x,i)=>i%4===3 ? 255 : x),mask:new Uint8Array(mask)});
  const bella=layer(10,[255,0,0,0]),erika=layer(140,[0,255,0,0]),mia=layer(210,[0,0,255,0]);
  const pair=composeIsolatedLayers(background,4,1,[bella,erika]);
  assert.deepEqual([...pair],[10,10,10,255,140,140,140,255,255,255,255,255,255,255,255,255]);
  assert.deepEqual([...composeIsolatedLayers(background,4,1,[bella,erika,mia]).slice(8,12)],[210,210,210,255]);
  assert.throws(()=>composeIsolatedLayers(background,4,1,[bella,layer(11,[255,0,0,0])]),/overlap/);
});
