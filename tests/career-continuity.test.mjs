import assert from "node:assert/strict";
import {test} from "node:test";
import {careerPromptBytes,careerReadTimeoutMs,mentionedCareerMilestone,readCareerMilestone,withCareerMilestone} from "../lib/career-continuity.ts";
import {readToday} from "../lib/today-summary.ts";

test("Today calls only the read RPC and group prompts skip milestone reads",async t=>{
  const previous={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY};
  process.env.SUPABASE_URL="https://career.test";process.env.SUPABASE_SECRET_KEY="sb_secret_fixture";
  t.after(()=>{
    if(previous.url===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=previous.url;
    if(previous.key===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=previous.key;
  });
  const calls=[];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    const route=new URL(url);
    assert.equal(route.hostname,"career.test");
    calls.push(route.pathname);
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json([]);
  });
  assert.equal(await readCareerMilestone("mia","group"),null);
  assert.deepEqual(await readToday(),[]);
  assert.deepEqual(calls,["/rest/v1/rpc/erika_today_summary"]);
  assert.equal(careerReadTimeoutMs,200);
});

test("career prompt fits existing limits and acknowledgment needs delivered milestone wording",()=>{
  const event={id:"test-id",line:"I got promoted to Shift Lead!"};
  const base=[{role:"system",content:"Existing context"},{role:"user",content:"How was work?"}];
  const augmented=withCareerMilestone(base,event);
  assert.match(augmented[0].content,/I got promoted/);
  assert.ok(Buffer.byteLength(augmented[0].content)-Buffer.byteLength(base[0].content)<=careerPromptBytes);
  const full=[base[0],{role:"user",content:"é".repeat(6440)}];
  assert.strictEqual(withCareerMilestone(full,event),full);
  assert.equal(mentionedCareerMilestone("No news.",event),null);
  assert.equal(mentionedCareerMilestone(event.line,event),event.id);
});
