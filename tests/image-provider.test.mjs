import assert from "node:assert/strict";
import {test} from "node:test";
import {imageProvider, falIdentity, falInput, submitFal, pollFal} from "../supabase/functions/erika-life/image-provider.ts";
import {downloadPhoto} from "../lib/photo-download.ts";

test("new jobs require explicit staging opt-in and pending jobs retain their provider", () => {
  const env={SUPABASE_URL:"https://mvkpgxqpcwsrdiqywohk.supabase.co"};
  const get=k=>env[k];
  assert.equal(imageProvider(get),"replicate");
  env.IMAGE_PROVIDER="fal";
  assert.equal(imageProvider(get),"fal");
  assert.equal(imageProvider(get,"abc"),"replicate");
  env.IMAGE_PROVIDER="replicate";
  assert.equal(imageProvider(get,"fal:abc"),"fal");
  env.IMAGE_PROVIDER="invalid";
  assert.throws(()=>imageProvider(get));
  env.IMAGE_PROVIDER="fal"; env.SUPABASE_URL="https://other.invalid";
  assert.throws(()=>imageProvider(get));
});

test("fal submits the composed portrait once and resolves its queued image", async () => {
  const env={FAL_KEY:"fixture", FAL_LORA_MIA_URL:"https://weights.invalid/mia",FAL_LORA_MIA_SCALE:"0.9"};
  const read=k=>env[k];
  const identity=falIdentity(read,"mia",1);
  const payload=falInput("MIAV1, composed portrait",identity,true);
  assert.deepEqual(payload,{prompt:"MIAV1, composed portrait",loras:[{path:env.FAL_LORA_MIA_URL,scale:0.9}],image_size:{width:576,height:1024},enable_safety_checker:false});
  assert.equal(falInput("fixture",identity,false).enable_safety_checker,true);
  assert.throws(()=>falIdentity(read,"bella",1));
  const queue={submit:async (endpoint,{input})=>{
    assert.equal(endpoint,"fal-ai/flux-lora");assert.deepEqual(input,payload);return {request_id:"test-1"};
  },status:async (_, options)=>{assert.equal(options.requestId,"test-1");return {status:"COMPLETED"};},
  result:async ()=>({data:{images:[{url:"https://v3.fal.media/result.jpg"}]}})};
  const id=await submitFal(payload,async()=>queue);
  assert.equal(id,"fal:test-1");
  assert.equal((await (await pollFal(id,async()=>queue)).json()).output,"https://v3.fal.media/result.jpg");
  let attempts=0;
  await assert.rejects(submitFal(payload,async()=>({submit(){attempts++;throw Error("timeout");}})));
  assert.equal(attempts,1);
  assert.equal((await pollFal(id,async()=>({status(){throw {status:503};}}))).status,503);
  await assert.rejects(downloadPhoto("https://fal.media.evil.invalid/x","fal"),/unexpected/);
  await assert.rejects(downloadPhoto("https://v3.fal.media/x"),/unexpected/);
});

test("Erika can use fal while other characters and in-flight jobs retain their provider", () => {
  const env = {SUPABASE_URL:"https://mvkpgxqpcwsrdiqywohk.supabase.co", IMAGE_PROVIDER_ERIKA:"fal"};
  const read = name => env[name];
  assert.equal(imageProvider(read,null,"erika"),"fal");
  for (const other of ["bella","mia"]) assert.equal(imageProvider(read,null,other),"replicate");
  assert.equal(imageProvider(read,"existing","erika"),"replicate");
  delete env.IMAGE_PROVIDER_ERIKA;
  assert.equal(imageProvider(read,"fal:existing","erika"),"fal");
});
