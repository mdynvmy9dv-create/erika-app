import assert from "node:assert/strict";
import {test} from "node:test";
import {drainRequestedPhotos} from "../supabase/functions/erika-life/requested-photos.ts";

test("all three photo jobs reserve once, resume storage without another prediction, and honor a low budget",async t=>{
  const now = new Date("2026-11-29T20:50:00Z");
  t.mock.method(globalThis,"fetch",async (input,options={})=>{
    const url=new URL(input);
    const parts=url.pathname.split("/");
    const resource=parts.at(-1);
    let result;
    if (url.hostname==="db.fixture") {
      if (resource==="erika_requested_photos") {
        if (options.method==="PATCH") {
          Object.assign(current,JSON.parse(options.body));
          result=[current];
        } else result=["queued","starting","pending"].includes(current.status) ? [current] : [];
      } else if (resource==="erika_photo_model_active") result=[{erika_photo_model_configs:config}];
      else if (resource==="erika_approved_character_photo_identities") result=[{character_id:current.thread,...config,trigger_word:config.trigger}];
      else if (resource==="erika_delivery_settings") result=[{photo_reservation_cents:25}];
      else if (resource==="erika_reserve_budget") {reservations++;result=budgetAllowed;}
      else if (resource==="erika_usage_reservations") result=[];
      else if (parts.includes("storage")) {
        if (!storageAvailable) return new Response(null,{status:503});
        uploads++;
        return new Response(null,{status:200});
      }
    } else if (url.hostname==="api.replicate.com" && options.method==="POST") {
      submissions++;
      const request=JSON.parse(options.body);
      assert.equal(request.version,config.version);
      assert.match(request.input.prompt,new RegExp(config.trigger));
      if (reject) return new Response(null,{status:422});
      result={id:"pred1"};
    } else if (url.hostname==="api.replicate.com") {
      result={status:predictionStatus,version:config.version,metrics:{predict_time:2.5},output:["https://replicate.delivery/fixture.jpg"]};
    } else if (url.hostname==="replicate.delivery") {
      return new Response(Uint8Array.of(255,216,255,0),{headers:{"Content-Type":"image/jpeg"}});
    }
    assert.notEqual(result,undefined,url.href);
    return Response.json(result);
  });

  const env={SUPABASE_URL:"https://db.fixture",SUPABASE_SERVICE_ROLE_KEY:"fixture",REPLICATE_API_TOKEN:"fixture"};
  const previous=Object.fromEntries(Object.keys(env).map(name=>[name,process.env[name]]));
  const originalDeno=globalThis.Deno;
  Object.assign(process.env,env);
  globalThis.Deno={env:{get:name=>env[name]}};
  t.after(()=>{
    globalThis.Deno=originalDeno;
    for (const [name,value] of Object.entries(previous)) {
      if (value===undefined) delete process.env[name]; else process.env[name]=value;
    }
  });

  let current,reservations,submissions,uploads,storageAvailable,budgetAllowed,reject,predictionStatus;
  const config={model:"fixture/solo",version:"a".repeat(64),trigger:"FIXTURE",label:"Fixture model",parameters:{}};
  function reset(thread) {
    current={id:crypto.randomUUID(),thread,created_at:now.toISOString(),status:"queued",prompt:"Gym portrait"};
    reservations=0;submissions=0;uploads=0;storageAvailable=true;budgetAllowed=true;reject=false;predictionStatus="succeeded";
  }
  for (const thread of ["erika","bella","mia"]) {
    reset(thread);
    await drainRequestedPhotos(now);
    assert.equal(current.status,"pending");
    await drainRequestedPhotos(now);
    assert.equal(current.status,"done");
    assert.deepEqual(current.submitted_input.providerResult,{status:"succeeded",version:config.version,seconds:2.5});
    assert.match(current.image_path,new RegExp("/api/photos/"+thread+"-request-"));
    await drainRequestedPhotos(now);
    assert.deepEqual([reservations,submissions,uploads],[1,1,1]);
  }
  reset("mia");
  budgetAllowed=false;
  await drainRequestedPhotos(now);
  assert.deepEqual([current.status,current.failure_code,submissions],["failed","budget",0]);
  reset("bella");
  reject=true;
  await drainRequestedPhotos(now);
  assert.deepEqual([current.status,current.failure_code,submissions],["failed","provider_rejected",1]);
  reset("erika");
  predictionStatus="canceled";
  await drainRequestedPhotos(now);
  await drainRequestedPhotos(now);
  assert.deepEqual([current.status,current.failure_code,current.submitted_input.providerResult.status,uploads],
    ["failed","provider_failed","canceled",0]);
  reset("erika");
  storageAvailable=false;
  await drainRequestedPhotos(now);
  await drainRequestedPhotos(now);
  assert.deepEqual([current.status,current.failure_code,submissions],["failed","storage",1]);
  storageAvailable=true;
  current.status="pending"; // The database retry RPC restores this state for a saved prediction.
  await drainRequestedPhotos(now);
  assert.deepEqual([current.status,reservations,submissions,uploads],["done",1,1,1]);
});
