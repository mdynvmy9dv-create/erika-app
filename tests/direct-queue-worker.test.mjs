import assert from "node:assert/strict";
import {test} from "node:test";
import {clothingActivity} from "../lib/wardrobe-routine.ts";

const target="https://mvkpgxqpcwsrdiqywohk.supabase.co";
const requestId="00000000-0000-4000-8000-000000000011";
const ends="2030-03-03T02:00:00.000Z";

async function workerFixture(t,mode) {
  const before={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY,xai:process.env.XAI_API_KEY};
  process.env.SUPABASE_URL=target;
  process.env.SUPABASE_SECRET_KEY="sb_secret_fixture";
  process.env.XAI_API_KEY="fixture";
  t.after(()=>{
    if (before.url===undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL=before.url;
    if (before.key===undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY=before.key;
    if (before.xai===undefined) delete process.env.XAI_API_KEY; else process.env.XAI_API_KEY=before.xai;
  });
  const calls=[];
  t.mock.method(globalThis,"fetch",async (input,init={})=>{
    const url=new URL(input);
    assert.ok([target,"https://api.x.ai"].includes(url.origin),"fixture must never call an external service");
    const endpoint=url.pathname.split("/").at(-1);
    const body=init.body && JSON.parse(init.body);
    calls.push({endpoint,body});
    if (endpoint==="erika_claim_direct") return Response.json(mode==="no-lease" ? [] : [{
      target_revision:12,request_id:requestId,first_message_id:3,attempts:0,
      queued_at:new Date().toISOString(),due_at:new Date().toISOString(),
    }]);
    if (mode==="live-fixture" || mode==="shift") {
      if (endpoint==="erika_world_current") return Response.json([]);
      if(endpoint==="erika_today_summary") return Response.json([]);
      if(endpoint==="erika_work_shifts") return Response.json([{state:"scheduled",starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+3600000).toISOString()}]);
      if(endpoint==="messages" && url.searchParams.has("or")) return Response.json([{text:"I prefer music with breakfast."},{text:"I prefer quiet mornings."}]);
      if (endpoint==="messages") return Response.json([
        {role:"user",text:"Can you bring a snack?",metadata:{erika_source_id:"direct-user:older"}},
        {role:"user",text:mode==="shift"?"Are you working now?":"Remember to bring an apple too.",metadata:{erika_source_id:"direct-user:"+requestId}},
      ]);
      if (endpoint==="erika_state") return Response.json([{scene_at:new Date().toISOString(),location:"Fixture home",name_for_user:"Alex",top:"Shirt",bottom:"Jeans"}]);
      if (endpoint==="erika_recent_career_milestone") return Response.json(null);
      if (endpoint==="erika_read_continuity") return new Response(null,{status:503});
      if (endpoint==="erika_diary") return new Response(null,{status:503});
      if (["erika_room_sessions","erika_wardrobe","erika_profile","erika_imported_memories","erika_character_memories","erika_visual_environments","erika_life_events"].includes(endpoint)) return Response.json([]);
      if (endpoint==="erika_closet") return Response.json([{current_outfit:{...clothingActivity(new Date()),description:"Shirt and jeans"}}]);
      if (endpoint==="erika_model_routes") return Response.json([{task:"direct",provider:"xai",model:"grok-4.3"}]);
      if (["erika_start_direct_attempt","erika_reserve_text","erika_settle_text","erika_finish_direct_continuity"].includes(endpoint)) return Response.json(true);
      if (endpoint==="completions") return Response.json({
        choices:[{message:{content:'{"type":"text","message":"I can bring both.","affect":{"reaction":"warm","coping":"reassure"}}'}}],usage:{cost_in_usd_ticks:101},
      });
    }
    if (endpoint==="erika_world_current") {
      if (mode==="db-error") return new Response(null,{status:503});
      return Response.json([{ends_at:ends}]);
    }
    if (endpoint==="erika_release_direct") return Response.json(null);
    assert.fail("Unexpected fixture request "+endpoint);
  });
  const {resolveDirectReply}=await import("../lib/direct-reply-worker.ts");
  return {calls,result:await resolveDirectReply(requestId)};
}

test("authoritative direct deferral releases the lease until the recorded end without spending",async t=>{
  const {calls,result}=await workerFixture(t,"defer");
  assert.equal(result.type,"deferred");
  const release=calls.find(call=>call.endpoint==="erika_release_direct");
  assert.equal(release.body.resume_at,ends);
  assert.equal(release.body.failed_attempt,false);
  assert.equal(release.body.lease_key,calls[0].body.lease_key);
  assert.equal(calls.length,3);
});

test("a failed required direct availability read is retryable and consumes no provider reservation",async t=>{
  const {calls,result}=await workerFixture(t,"db-error");
  assert.equal(result.type,"error");
  assert.equal(calls.at(-1).body.terminal,false);
  assert.equal(calls.at(-1).body.failed_attempt,true);
  assert.equal(calls.length,3);
});

test("an already leased or absent direct job performs no context or provider calls",async t=>{
  const {calls,result}=await workerFixture(t,"no-lease");
  assert.equal(result.type,"deferred");
  assert.deepEqual(calls.map(call=>call.endpoint),["erika_claim_direct"]);
});

test("direct fast path sends all unanswered text and settles usage despite optional diary failure",async t=>{
  const {calls,result}=await workerFixture(t,"live-fixture");
  assert.deepEqual(result,{type:"text",message:"I can bring both."});
  const completion=calls.find(call=>call.endpoint==="completions");
  assert.match(completion.body.messages[0].content,/Currently within Erika.s recorded shift/);
  assert.match(completion.body.messages[0].content,/I prefer music with breakfast.*I prefer quiet mornings/);
  assert.match(completion.body.messages[0].content,/Only attribute an injury/);
  assert.match(completion.body.messages[1].content,/UNANSWERED MESSAGES \(oldest first\):\nCan you bring a snack\?\nRemember to bring an apple too/);
  assert.equal(calls.find(c=>c.endpoint==="erika_settle_text").body.actual_ticks,101);
  assert.ok(calls.findIndex(c=>c.endpoint==="erika_settle_text")<calls.findIndex(c=>c.endpoint==="erika_finish_direct_continuity"));
  const commit=calls.find(c=>c.endpoint==="erika_finish_direct_continuity").body;
  assert.equal(commit.expected,12);
  assert.equal(commit.reaction,"warm");
  assert.equal(commit.coping_style,"reassure");
  assert.equal(calls.filter(c=>c.endpoint==="completions").length,1);
});

test("uncommitted correction precedes stored statements; shift end is exclusive",async()=>{
  const {directGrounding}=await import("../lib/direct-grounding.ts");
  const shift={state:"scheduled",starts_at:"2026-12-11T16:00:00Z",ends_at:"2026-12-11T22:00:00Z"};
  const render=t=>directGrounding(new Date(t),[shift],[{text:"I dislike music with breakfast."}],[{text:"I prefer music with breakfast."}],"What do I like with breakfast?");
  assert.match(render(shift.starts_at),/Currently within Erika.s recorded shift/);
  assert.match(render(shift.ends_at),/Most recent recorded shift ended/);
  assert.match(render(shift.ends_at),/I prefer music with breakfast/);
  assert.doesNotMatch(render(shift.ends_at),/I dislike music with breakfast/);
  assert.match(render("2026-12-11T16:07:00Z"),/8:07 AM.*on_shift/);
  assert.match(render("2026-12-11T15:00:00Z"),/Next recorded shift starts/);
});

test("direct schedule answer commits through the lease without reserving or calling a model",async t=>{
  const {calls,result}=await workerFixture(t,"shift");
  assert.match(result.message,/on shift now/);
  assert.equal(calls.find(c=>c.endpoint==="erika_finish_direct_continuity").body.body,result.message);
  assert.ok(!calls.some(c=>["completions","erika_reserve_text"].includes(c.endpoint)));
});
