import assert from "node:assert/strict";
import {test} from "node:test";
import {requeueUnstartedSocialReply} from "../lib/social-reply-retry.ts";

test("only an unreserved failed turn can be requeued, once, on its original ID",async t=>{
  const previous={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY};
  process.env.SUPABASE_URL="https://db.fixture";
  process.env.SUPABASE_SECRET_KEY="sb_secret_fixture";
  t.after(()=>{
    if (previous.url===undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL=previous.url;
    if (previous.key===undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY=previous.key;
  });
  const id="11111111-1111-4111-8111-111111111111";
  const due=new Date("2026-12-01T00:00:00Z");
  let reserved=true;
  let queued=false;
  let updates=0;
  t.mock.method(globalThis,"fetch",async (input,options)=>{
    const url=new URL(input);
    assert.equal(url.hostname,"db.fixture");
    if (url.pathname.endsWith("/erika_usage_reservations")) {
      assert.equal(url.searchParams.get("or"),"(event_key.eq.social-thread:"+id+",event_key.like.social-thread:"+id+":*)");
      return Response.json(reserved ? [{event_key:"social-thread:"+id}] : []);
    }
    updates++;
    assert.equal(options.method,"PATCH");
    assert.equal(url.searchParams.get("id"),"eq."+id);
    assert.equal(url.searchParams.get("thread"),"eq.group");
    assert.equal(url.searchParams.get("status"),"eq.failed");
    assert.equal(url.searchParams.get("failure_code"),"eq.budget_or_duplicate");
    assert.deepEqual(JSON.parse(options.body),{status:"pending",reply_due_at:due.toISOString(),reply_working_at:null,failure_code:null});
    if (queued) return Response.json([]);
    queued=true;
    return Response.json([{id,status:"pending"}]);
  });
  assert.equal(await requeueUnstartedSocialReply("group",id,due),undefined);
  assert.equal(updates,0);
  reserved=false;
  const results=await Promise.all([requeueUnstartedSocialReply("group",id,due),requeueUnstartedSocialReply("group",id,due)]);
  assert.equal(results.filter(row=>row?.id===id).length,1);
});
