import assert from "node:assert/strict";
import {test} from "node:test";
import {fictionalAffordability,fictionalContextBytes,fictionalReadTimeoutMs,fictionalSpendingSignal,withFictionalSpending} from "../lib/fictional-economy.ts";

test("only relevant private turns read a character's qualitative spending signal",async t=>{
  const before={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY};
  process.env.SUPABASE_URL="https://fictional.fixture";
  process.env.SUPABASE_SECRET_KEY="sb_secret_fixture";
  t.after(()=>{
    if (before.url===undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL=before.url;
    if (before.key===undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY=before.key;
  });
  const calls=[];
  t.mock.method(globalThis,"fetch",async(input,options)=>{
    const endpoint=new URL(input).pathname.split("/").at(-1);
    calls.push({endpoint,body:JSON.parse(options.body)});
    assert.ok(options.signal instanceof AbortSignal);
    return endpoint==="erika_fictional_spending_signal" ? Response.json("tight") : new Response(null,{status:503});
  });
  assert.equal(await fictionalSpendingSignal("mia","group","Can you afford a ticket?"),null);
  assert.equal(await fictionalSpendingSignal("mia","private","Want to go hiking?"),null);
  assert.equal(await fictionalSpendingSignal("mia","private","Can you afford a ticket?"),"tight");
  assert.deepEqual(calls,[{endpoint:"erika_fictional_spending_signal",body:{person:"mia"}}]);
  assert.equal(await fictionalAffordability("bella",{id:"fixture",starts_at:"2030-01-02T00:00:00Z"}),"unknown");
  assert.equal(fictionalReadTimeoutMs,250);
});

test("the discretionary signal fits the per-feature and existing router envelopes",()=>{
  const base=[{role:"system",content:"Existing context"},{role:"user",content:"How much are tickets?"}];
  assert.strictEqual(withFictionalSpending(base,null),base);
  const amended=withFictionalSpending(base,"tight");
  assert.match(amended[0].content,/fictional discretionary budget is tight/);
  assert.ok(Buffer.byteLength(amended[0].content)-Buffer.byteLength(base[0].content)<=fictionalContextBytes);
  assert.strictEqual(amended[1],base[1]);
  const full=[base[0],{role:"user",content:"é".repeat(6420)}];
  assert.strictEqual(withFictionalSpending(full,"available"),full);
});
