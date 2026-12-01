import assert from "node:assert/strict";
import {test} from "node:test";
import {readCharacterSnapshot} from "../lib/character-scene.ts";
import {persistErikaState,validateWorldMutation} from "../lib/shared-world-store.ts";
import {validWorldEntry} from "../lib/shared-world.ts";

const entry={id:"c4c26647-2728-44f5-85f0-23848f6dcb38",revision:1,kind:"event",title:"Coffee",detail:"",
  state:"proposed",audience:["alex","erika"],participants:["alex","erika"],organizer:"erika",
  starts_at:"2026-12-03T20:00:00Z",ends_at:"2026-12-03T21:00:00Z",source:"Fixture"};

test("central transition rejects owner actions, audience widening and closed-event revival",()=>{
  assert.throws(()=>validateWorldMutation({...entry,rsvps:{alex:"accepted"}},"calendar",entry),/owner/);
  assert.throws(()=>validateWorldMutation({...entry,audience:["alex","erika","mia"]},"calendar",entry),/audience/);
  assert.throws(()=>validateWorldMutation(entry,"owner",{...entry,state:"canceled"}),/reopen/);
  assert.throws(()=>validateWorldMutation({...entry,revision:0,kind:"activity"},"life"),/fictional participant/);
  assert.equal(validWorldEntry({...entry,rsvps:{erika:{decision:"counter_propose",
    starts_at:"2026-12-05T19:00:00Z",ends_at:"2026-12-05T20:00:00Z"}}}),true);
});

test("read-only snapshot keeps equipped outfit and room presence without writing",async t=>{
  process.env.SUPABASE_URL="https://world-fixture.test";
  process.env.SUPABASE_SECRET_KEY="sb_secret_fixture";
  const state={location:"home",top:"Legacy tee"};
  const room={id:entry.id,environment_id:"living-room",participants:["erika"],activity:"Reading"};
  t.mock.method(globalThis,"fetch",async(input,options)=>{
    assert.equal(options.method,undefined);
    const url=new URL(input);
    assert.equal(url.host,"world-fixture.test");
    switch(url.pathname.split("/").at(-1)){
      case "erika_room_sessions": return Response.json([room]);
      case "erika_world_current":
        assert.equal(url.searchParams.get("audience"),"cs.{erika}");
        return Response.json([{kind:"location",title:"Workplace"}]);
      case "erika_closet": return Response.json([{current_outfit:{description:"Equipped dress",day:"2026-11-30"}}]);
      case "erika_life_events": return Response.json([{content:{energy:"low"}}]);
      case "erika_visual_environments": return Response.json([{id:"living-room",name:"Living room"}]);
      default: assert.fail("Unexpected local fixture request "+url.pathname);
    }
  });
  const snapshot=await readCharacterSnapshot("erika",new Date("2026-12-01T19:00:00Z"),state);
  assert.equal(snapshot.location,"Living room");
  assert.equal(snapshot.clothing,"Equipped dress");
  assert.equal(snapshot.activity,"Reading");
  assert.equal(snapshot.energy,"low");
});

test("legacy state write sends only requested fields and uses an optimistic revision",async t=>{
  process.env.SUPABASE_URL="https://world-fixture.test";
  process.env.SUPABASE_SECRET_KEY="sb_secret_fixture";
  const expected="2026-12-01T19:00:00Z";
  t.mock.method(globalThis,"fetch",async(input,options)=>{
    const url=new URL(input);
    assert.equal(url.host,"world-fixture.test");
    assert.equal(url.searchParams.get("updated_at"),"eq."+expected);
    assert.equal(options.method,"PATCH");
    assert.deepEqual(Object.keys(JSON.parse(options.body)).sort(),["pose","updated_at"]);
    return Response.json([]);
  });
  assert.equal(await persistErikaState(expected,{pose:"Standing"}),undefined);
});
