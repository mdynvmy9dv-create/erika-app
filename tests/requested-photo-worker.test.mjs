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
      if (resource==="erika_photography_engine_state" || resource==="erika_model_routes" || resource==="erika_photo_style_state") result=[];
    } else if (url.hostname==="api.replicate.com" && options.method==="POST") {
      submissions++;
      wire=options.body;
      const request=JSON.parse(wire);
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

  let wire,current,reservations,submissions,uploads,storageAvailable,budgetAllowed,reject,predictionStatus;
  const config={model:"fixture/solo",version:"a".repeat(64),trigger:"FIXTURE",label:"Fixture model",parameters:{}};
  function reset(thread) {
    current={id:crypto.randomUUID(),thread,created_at:now.toISOString(),status:"queued",prompt:"Gym portrait"};
    reservations=0;submissions=0;uploads=0;storageAvailable=true;budgetAllowed=true;reject=false;predictionStatus="succeeded";
  }
  for (const thread of ["erika","bella","mia"]) {
    reset(thread);
    await drainRequestedPhotos(now);
    assert.equal(current.status,"pending");
    const adapterFile={erika:"XLabs-AI/flux-RealismLora/resolve/main/lora.safetensors",mia:"Emil1337/amateur-photography/resolve/main/amateur_snapshot.safetensors",bella:"Emil1337/amateur-photography/resolve/main/Improved_Amateur.safetensors"};
    assert.equal(JSON.parse(wire).input.extra_lora,"https://huggingface.co/"+adapterFile[thread]);
    assert.equal(JSON.parse(wire).input.extra_lora_scale,thread==="erika"?0.55:0.4);
    assert.equal(JSON.parse(wire).input.aspect_ratio,"9:16");
    assert.equal(JSON.parse(wire).input.guidance_scale,2.2);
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

  
  Object.assign(config,{model:"mdynvmy9dv-create/appone",version:"2e2bb88657f2b36356fe90276ba5094045abc973845231abb73b23660b8ff11a",
    trigger:"ERIKAV2",parameters:{aspect_ratio:"9:16",num_outputs:1,disable_safety_checker:true,go_fast:false,lora_scale:1,guidance_scale:3.5,num_inference_steps:28}});
  for (const [request,location,expected] of [
    ["Send me a front-camera selfie","Bedroom",/^ERIKAV2, a young woman in a close-up front-camera iPhone selfie from arm's length, phone out of frame/],
    ["bent over naked","Bedroom",/both palms braced flat against the mattress edge/],
    ["Send me a picture of your bare breasts","Bedroom",/topless with bare breasts/],
    ["on all fours in jeans","Bedroom",/jeans/],
    ["kneeling, not naked","Bedroom",/cotton tee/],
    ["prone on the bed","Campus Courtyard",/wooden headboard/],
  ]) {
    reset("erika");
    current.capture_context={request,location,activity:"",outfit:"cotton tee and jeans",hour:16};
    wire=undefined;
    await drainRequestedPhotos(now);
    assert.equal(current.status,"pending");
    const input=JSON.parse(wire).input;
    assert.match(input.prompt,expected);
    assert.equal(input.output_format,"png");
    assert.equal(input.num_inference_steps,36);
    assert.equal(input.guidance_scale,2.2);
    assert.equal(input.lora_scale,/selfie|breasts/.test(request) ? 0.85 : 0.8);
    assert.equal(input.megapixels,"1");
    assert.equal(input.go_fast,false);
    assert.equal(input.extra_lora,"https://huggingface.co/XLabs-AI/flux-RealismLora/resolve/main/lora.safetensors");
    assert.equal(input.extra_lora_scale,0.55);
    assert.equal(input.aspect_ratio,/bent over|all fours|prone/.test(request)?"3:4":"9:16");
    assert.match(input.prompt,/^ERIKAV2, a young woman/);
    assert.match(input.prompt,/visible pores, faint freckles, subtle under-eye creases, and wispy flyaway hair strands, zero beauty filter or airbrushing\.$/);
    if(request.includes("selfie")) assert.match(input.prompt,/cotton tee and jeans/);
    if(!/selfie|breasts/.test(request)) assert.doesNotMatch(input.prompt,/\bstands?\b|\bstanding\b/i);
    if(request.includes("jeans") || request.includes("not naked")) assert.doesNotMatch(input.prompt,/completely naked|bare buttocks/);
    if(location==="Campus Courtyard") assert.doesNotMatch(input.prompt,/courtyard/i);
    if((request==="bent over naked" || request.includes("selfie")) && process.env.PRINT_SHARPNESS_FIXTURE==="1") console.log("REPLICATE_WIRE",wire);
  }
});
