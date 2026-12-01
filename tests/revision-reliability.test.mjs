import assert from "node:assert/strict";
import {test} from "node:test";
import {resolveSocialReply} from "../lib/social-reply-worker.ts";
import {phoneUnavailableUntil} from "../lib/shared-world-store.ts";

const now=new Date("2026-12-01T18:00:00Z");
const first={id:"a",thread:"group",speaker:"Mia",message:"Can you bring snacks?",status:"pending",reply_due_at:now.toISOString(),created_at:"2026-12-01T17:59:57Z"};
const second={...first,id:"b",message:"Please include an apple.",created_at:"2026-12-01T17:59:59Z"};

function fixture(t,{history=[first,second],failedContext=false,unavailable,stale=false,unclaimed=false,budgetDenied=false}={}) {
  const env={SUPABASE_URL:"https://phase.fixture",SUPABASE_SECRET_KEY:"sb_secret_fixture",XAI_API_KEY:"fixture"};
  const old=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  t.after(()=>{for (const key of Object.keys(env)) old[key]===undefined ? delete process.env[key] : process.env[key]=old[key];});
  const calls=[];
  t.mock.method(globalThis,"fetch",async (input,options={})=>{
    const url=new URL(input);
    const data=options.body ? JSON.parse(options.body) : undefined;
    const endpoint=url.pathname.split("/").at(-1);
    calls.push({endpoint,url,data});
    if (url.hostname==="api.x.ai") return Response.json({choices:[{message:{content:'{"reply":"I’ll bring both."}'}}],usage:{cost_in_usd_ticks:100}});
    if (endpoint==="erika_model_routes") return Response.json([{task:"direct",provider:"xai",model:"grok-4.3"}]);
    if (endpoint==="erika_conversation_revisions") return Response.json([{version:3}]);
    if (endpoint==="erika_reserve_text") return Response.json(!budgetDenied);
    if (endpoint==="erika_settle_text") return Response.json(true);
    if (endpoint==="erika_finish_social_continuity") return Response.json(stale ? [] : [{...second,status:"done",reply:data.body}]);
    if (endpoint==="erika_read_continuity") return Response.json({signals:[],beliefs:[]});
    if (endpoint==="erika_world_current") {
      if (url.searchParams.has("participants")) return Response.json(unavailable ? [{ends_at:unavailable}] : []);
      return Response.json([]);
    }
    if (endpoint==="erika_character_memories") return failedContext ? new Response(null,{status:503}) : Response.json([]);
    if (endpoint==="erika_social_turns") {
      if (options.method==="PATCH") return Response.json(unclaimed ? [] : [{...second,reply_working_at:now.toISOString()}]);
      return Response.json([...history].reverse());
    }
    throw Error("Unexpected fixture URL "+url);
  });
  return calls;
}

test("one social draft carries consecutive unread messages and settles before a stale commit is rejected",async t=>{
  const calls=fixture(t,{stale:true});
  assert.equal(await resolveSocialReply(second,now),false);
  const completion=calls.find(call=>call.endpoint==="completions");
  const user=JSON.parse(completion.data.messages[1].content);
  assert.equal(user.newMessageFromAlex,first.message+"\n"+second.message);
  assert.equal(calls.find(call=>call.endpoint==="erika_finish_social_continuity").data.expected,3);
  assert.ok(calls.findIndex(call=>call.endpoint==="erika_settle_text")<calls.findIndex(call=>call.endpoint==="erika_finish_social_continuity"));
  assert.equal(calls.find(call=>call.endpoint==="erika_settle_text").data.actual_ticks,100);
  const recollections=calls.find(call=>call.endpoint==="erika_character_memories");
  assert.equal(recollections.url.searchParams.get("source_type"),"eq.group");
  assert.equal(recollections.url.searchParams.get("character_id"),"eq.mia");
  assert.equal(calls.find(c=>c.endpoint==="erika_read_continuity").data.audience,"group");
});

test("unavailable core recollections abort inference before budget admission",async t=>{
  const calls=fixture(t,{failedContext:true});
  assert.equal(await resolveSocialReply(second,now),false);
  assert.ok(calls.some(call=>call.data?.status==="failed"));
  assert.ok(!calls.some(call=>call.endpoint==="completions"||call.endpoint==="erika_reserve_text"));
});

test("current world unavailability defers to the recorded end time without an AI call",async t=>{
  const until="2026-12-01T19:20:00Z";
  const calls=fixture(t,{unavailable:until});
  assert.equal(await phoneUnavailableUntil("mia",now),until);
  assert.equal(await resolveSocialReply(second,now),false);
  assert.ok(calls.some(call=>call.data?.reply_due_at===until && call.data.reply_working_at===null));
  assert.ok(!calls.some(call=>call.endpoint==="completions"));
});

test("an already claimed job cannot start inference again",async t=>{
  const calls=fixture(t,{unclaimed:true});
  assert.equal(await resolveSocialReply(second,now),false);
  assert.equal(calls.length,1);
});

test("budget admission rejection never invokes the model or commits a draft",async t=>{
  const calls=fixture(t,{budgetDenied:true});
  assert.equal(await resolveSocialReply(second,now),false);
  assert.ok(calls.some(call=>call.data?.failure_code==="budget_or_duplicate"));
  assert.ok(!calls.some(call=>call.endpoint==="completions"||call.endpoint==="erika_finish_social_continuity"));
});

test("a recorded return to availability resumes the newest turn with all unread messages",async t=>{
  const calls=fixture(t);
  assert.equal(await resolveSocialReply(second,now),true);
  const draft=calls.find(call=>call.endpoint==="completions");
  assert.ok(draft.data.messages[1].content.includes("Can you bring snacks?"));
  assert.ok(draft.data.messages[1].content.includes("Please include an apple."));
  const commit=calls.find(call=>call.endpoint==="erika_finish_social_continuity");
  assert.equal(commit.data.turn_id,second.id);
  assert.equal(commit.data.owned_lease,now.toISOString());
  assert.equal(commit.data.recollections.length,3);
});
