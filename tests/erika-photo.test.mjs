import assert from "node:assert/strict";
import { test } from "node:test";
import { erikaPhotoPrediction } from "../lib/erika-photo.ts";

test("selects the trained Erika version and preserves prompt text and order", () => {
  const prompt = "Photorealistic mirror selfie of Erika. She stands sideways. Light-blue skinny jeans.";
  assert.deepEqual(erikaPhotoPrediction(prompt), {
    version: "4bad9e6b5d56fafc94e485713e811282ac2102a3f5df5da22fa95c3099daf236",
    input: { prompt: `ERIKAFINAL, ${prompt}` },
  });

  const triggeredPrompt = `ERIKAFINAL, ${prompt}`;
  assert.equal(erikaPhotoPrediction(triggeredPrompt).input.prompt, triggeredPrompt);
});

test("dashboard configuration switches trigger and parameters without inheriting the legacy trigger", async () => {
  const {parsePhotoConfig} = await import("../lib/erika-photo.ts");
  const config = parsePhotoConfig({
    model:"owner/new-model",version:"a".repeat(64),trigger:"ERA.NEW",label:"Retrained",parameters:{aspect_ratio:"9:16",seed:123},
  });
  assert.ok(config);
  assert.deepEqual(erikaPhotoPrediction("ERIKAFINAL, casual portrait",config), {
    version:"a".repeat(64),input:{aspect_ratio:"9:16",seed:123,prompt:"ERA.NEW, casual portrait"},
  });
  assert.equal(erikaPhotoPrediction("ERA.NEW, other angle",config).input.prompt,"ERA.NEW, other angle");
  assert.equal(parsePhotoConfig({...config,parameters:{prompt:"override"}}),undefined);
});

test("ERIKAV2 prioritizes mirror and phone direction while using the selected scene", async () => {
  const {currentPhotoScene} = await import("../lib/photo-scene.ts");
  const config = {model:"owner/appone",version:"b".repeat(64),trigger:"ERIKAV2",label:"V2",parameters:{lora_scale:1,aspect_ratio:"9:16"}};
  const scene = currentPhotoScene("Mirror selfie after training.",{
    day:"2026-11-29",occasion:"gym",items:["shirt"],description:"Approved gray T-shirt",reason:"Scheduled gym session",
  });
  const result = erikaPhotoPrediction(scene,config);
  assert.match(result.input.prompt,/^ERIKAV2, Vertical 9:16 mirror selfie.*phone held near shoulder height/);
  assert.match(result.input.prompt,/Inside Erika’s gym/);
  assert.match(result.input.prompt,/Approved gray T-shirt/);
  assert.equal(Object.hasOwn(result.input,"seed"),false);
});

test("daily activity selects stable visual environments without overriding work and gym", async () => {
  const {environmentId} = await import("../lib/visual-environments.ts");
  const {currentPhotoScene} = await import("../lib/photo-scene.ts");
  assert.equal(environmentId("work", "Coffee-shop shift","bedroom"),"workplace");
  assert.equal(environmentId("gym","Training"),"gym");
  assert.equal(environmentId("lounge","Bedtime"),"bedroom");
  assert.equal(environmentId("lounge","Relaxing","kitchen"),"kitchen");
  assert.equal(environmentId("evening","Outing"),null);
  const environment = {id:"workplace",name:"Coffee shop",description:"Green tile, espresso machine and oak counter.",revision:1};
  const outfit = {day:"2026-11-29",occasion:"work",items:["shirt"],description:"Gray shirt",reason:"Coffee-shop shift"};
  for (const opening of ["Natural photo of Erika","Spontaneous selfie"]) {
    const prompt = currentPhotoScene(opening,outfit,environment);
    assert.match(prompt,/Green tile, espresso machine and oak counter/);
    assert.match(prompt,/Coffee-shop shift/);
    assert.match(prompt,/Gray shirt/);
  }
});

test("detail adapter resolves character and global overrides independently",async()=>{
  const {detailAdapter}=await import("../lib/erika-photo.ts");
  const vars={REPLICATE_DETAIL_EXTRA_LORA:"global",REPLICATE_DETAIL_EXTRA_LORA_MIA:"mia",
    REPLICATE_DETAIL_EXTRA_LORA_SCALE:"0.48",REPLICATE_DETAIL_EXTRA_LORA_MIA_SCALE:"0"};
  const get=key=>vars[key];
  assert.deepEqual(detailAdapter("mia",get),{url:"mia",scale:0});
  assert.deepEqual(detailAdapter("bella",get),{url:"global",scale:0.48});
  vars.REPLICATE_DETAIL_EXTRA_LORA_MIA_SCALE="4";
  assert.equal(detailAdapter("mia",get).scale,0.48);
  delete vars.REPLICATE_DETAIL_EXTRA_LORA_SCALE;
  assert.deepEqual(detailAdapter("bella",get),{url:"global",scale:0.55});
});
