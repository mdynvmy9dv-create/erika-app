import assert from "node:assert/strict";
import { test } from "node:test";
import { queueReply, resolveDeferredReply } from "../lib/deferred-reply.ts";

test("a busy-day reply is reserved, delivered once, and skipped during quiet hours", async t => {
  const env={SUPABASE_URL:"https://fixture.invalid",SUPABASE_SECRET_KEY:"sb_secret_fixture",OPENAI_API_KEY:"fixture"};
  const before={...process.env};
  Object.assign(process.env,env);
  t.after(()=>{for(const key of Object.keys(env)){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}});
  let item;
  let calls=0;
  let published=0;
  const now=new Date("2026-11-29T18:00:00Z");
  t.mock.method(globalThis,"fetch",async (input,options={})=>{
    const url=new URL(input);
    const body=options.body?JSON.parse(options.body):{};
    if(url.hostname==="api.openai.com"){
      calls++;
      assert.match(body.messages[1].content,/Would you like coffee/);
      return Response.json({choices:[{message:{content:"Yes, coffee sounds great."}}]});
    }
    if(url.pathname.endsWith("/erika_model_routes"))return Response.json([{task:"background",provider:"openai",model:"gpt-4o-mini"}]);
    if(url.pathname.endsWith("/erika_profile")||url.pathname.endsWith("/erika_life_events")||url.pathname.endsWith("/erika_imported_memories"))return Response.json([]);
    if(url.pathname.endsWith("/erika_reserve_budget"))return Response.json(true);
    if(url.pathname.endsWith("/erika_append_message")){published++;assert.equal(body.import_key,"deferred:2026-11-29");return Response.json(true);}
    if(options.method==="POST"){
      if(item)return Response.json([]);
      item={...body,status:"pending",attempts:0};
      return Response.json([item]);
    }
    if(options.method==="PATCH"){
      if(url.searchParams.get("attempts") && Number(url.searchParams.get("attempts").slice(3))!==item.attempts)return Response.json([]);
      Object.assign(item,body);
      return Response.json([item]);
    }
    return Response.json(item?.status==="pending" ? [item] : []);
  });
  assert.equal(await queueReply("2026-11-29","Would you like coffee?",now),true);
  assert.equal(await queueReply("2026-11-29","Second message",now),false);
  const allowed={provider:"openai",model:"gpt-4o-mini"};
  assert.equal(await resolveDeferredReply(new Date("2026-11-30T06:00:00Z"),allowed),"quiet_hours");
  const due=new Date("2026-11-29T18:20:00Z");
  await Promise.all([resolveDeferredReply(due,allowed),resolveDeferredReply(due,allowed)]);
  assert.equal(await resolveDeferredReply(due,allowed),"idle");
  assert.equal(calls,1);
  assert.equal(published,1);
});
