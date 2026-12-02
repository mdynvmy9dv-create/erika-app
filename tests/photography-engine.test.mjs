import assert from "node:assert/strict";
import {test} from "node:test";
import {preparePhotograph} from "../lib/photography/engine.ts";
import {cameraFixtures} from "../lib/photography/fixtures.ts";
import {parseEngineConfig,photoProfileIds} from "../lib/photography/profiles.ts";
import {replicatePhotoPayload} from "../lib/photography/replicate.ts";
import {parseGrokPhotoScene} from "../lib/photography/scene.ts";

const changes={camera:"rear",framing:"wide",subject:"character",pose:"side profile",
  clothing:"Purple coat",location:"unrelated store",environment:"A new turquoise wall",steps:99,identity:"A different person",bodyPosition:"Wider hips"};
const scene=parseGrokPhotoScene(changes);
const schema={prompt:{type:"string"},seed:{type:"integer"},guidance_scale:{type:"number",minimum:1,maximum:8},
  num_inference_steps:{type:"integer"},disable_safety_checker:{type:"boolean"}};
const ids={erika:"ERIKAV2",bella:"ERIKAFINAL",mia:"MIAV1"};
const identity=trigger=>({model:"fixture/model",version:"a".repeat(64),trigger,label:"Fixture",
  parameters:{guidance_scale:3.5,num_inference_steps:28,disable_safety_checker:false}});

test("12 dry plans preserve identity, explicit clothing, composition and matching environment",()=>{
  assert.equal(photoProfileIds.length,11);
  assert.equal(Object.hasOwn(scene.details,"identity"),false);
  assert.equal(Object.hasOwn(scene.details,"steps"),false);
  assert.equal(Object.hasOwn(scene.details,"bodyPosition"),false);
  for (const [character,trigger] of Object.entries(ids)) {
    for (const [name,moment] of Object.entries(cameraFixtures)) {
      const prepared=preparePhotograph(character,moment,identity(trigger),scene);
      const payload=replicatePhotoPayload(prepared,schema,62741);
      assert.ok(payload.input.prompt.startsWith(trigger+", "));
      assert.match(payload.input.prompt,/Local|gym|kitchen|pool|bedroom/i);
      assert.ok(!payload.input.prompt.includes(moment.request));
      assert.match(payload.input.prompt,({ordinary:/denim jacket/i,athletic:/black leggings/i,swimwear:/navy one-piece swimsuit/i,lingerie:/navy lingerie/i})[name]);
      assert.doesNotMatch(payload.input.prompt,/Purple coat|turquoise wall|white tee and blue jeans|unrelated store/i);
      assert.equal(payload.input.seed,62741);
      assert.equal(payload.input.guidance_scale,3.5);
      assert.equal(payload.input.num_inference_steps,28);
      if (name!=="ordinary") assert.match(payload.input.prompt,/both feet inside the frame/);
      if (name==="lingerie") assert.match(payload.input.prompt,/She is rear-facing/);
      if (name==="athletic") assert.match(payload.input.prompt,/Mirror selfie/);
    }
  }
});

test("object photos omit identity and photography profile overrides never change safety",()=>{
  const shot={request:"Photo of just the room, no people. ERIKAV2",location:"A small living room",outfit:"Blue tee",activity:"At home"};
  const prepared=preparePhotograph("erika",shot,identity("ERIKAV2"),scene);
  assert.equal(prepared.profile,"environment");
  assert.doesNotMatch(replicatePhotoPayload(prepared,schema).input.prompt,/ERIKAV2|Blue tee/);
  assert.equal(parseEngineConfig({profiles:{everyday:{parameters:{disable_safety_checker:true}}}}),undefined);
  assert.throws(()=>replicatePhotoPayload(prepared,{prompt:{type:"string"}}),/Unsupported Replicate input/);
});

test("profile override precedence preserves the approved model pin",()=>{
  const cfg=parseEngineConfig({profiles:{everyday:{parameters:{guidance_scale:4}}},
    characters:{erika:{everyday:{parameters:{guidance_scale:4.5}}}}});
  const baseline=identity("ERIKAV2");
  const shot=preparePhotograph("erika",{request:"Take a candid portrait.",location:"Kitchen",outfit:"Black tee",activity:"At home"},baseline,undefined,cfg);
  const payload=replicatePhotoPayload(shot,schema);
  assert.equal(payload.version,baseline.version);
  assert.equal(payload.input.guidance_scale,4.5);
  assert.equal(baseline.parameters.guidance_scale,3.5);
});

test("final model input preserves coordinated exclusions and mixed outfit requests",()=>{
  for(const [request,positive,negative] of [
    ["Without wearing a shirt or bra",null,"shirt or bra"],
    ["Wear a blue dress without a jacket","blue dress","jacket"],
    ["No jacket or hoodie, wear a red shirt","red shirt","jacket or hoodie"],
    ["Wear a shirt and bra","shirt and bra",null],
  ]) {
    const moment={request,location:"Apartment",activity:"At home",outfit:"Black jacket and hoodie"};
    const prepared=preparePhotograph("mia",moment,identity("MIAV1"),scene);
    const prompt=replicatePhotoPayload(prepared,schema).input.prompt;
    if(positive) assert.ok(prompt.includes("She wears "+positive+"."));
    else assert.doesNotMatch(prompt,/She wears/i);
    if(negative) assert.ok(prompt.includes("She is without "+negative+"."));
    else assert.doesNotMatch(prompt,/without/i);
  }
});

test("whole-outfit absence survives both submit paths, while colour and exceptions stay clothed",async()=>{
  const {phonePhotoPrompt,resolvePhotoPlan}=await import("../lib/phone-photography.ts");
  const {erikaPhotoPrediction}=await import("../lib/erika-photo.ts");
  for(const [request,absent] of [["Without wearing anything, completely nude standing in front of a mirror",true],
    ["A mirror selfie wearing nothing",true],["A selfie wearing nothing but a blue dress",false],
    ["A nude coloured dress",false],["Standing, not completely nude",false],["A mirror selfie",false]]) {
    const moment={request,location:"Apartment",activity:"At home",outfit:"Gray joggers and slippers"};
    const config=identity("MIAV1");
    const outputs=[replicatePhotoPayload(preparePhotograph("mia",moment,config,scene),schema).input.prompt,
      erikaPhotoPrediction(phonePhotoPrompt(moment,resolvePhotoPlan("mia",moment)),config,true).input.prompt];
    for(const prompt of outputs) {
      assert.equal(prompt.includes("She is completely naked."),absent);
      if(absent) assert.doesNotMatch(prompt,/joggers|slippers|purple coat|she wears/i);
      else assert.match(prompt,/She wears/);
    }
  }
});

test("wardrobe override, reflected viewpoint and subject orientation coexist in both payloads",async()=>{
  const {phonePhotoPrompt,resolvePhotoPlan}=await import("../lib/phone-photography.ts");
  const {erikaPhotoPrediction}=await import("../lib/erika-photo.ts");
  const moment={request:"Wearing no clothing standing in front of a mirror, showing your backside",location:"Bedroom",activity:"At home",outfit:"Slip and socks"};
  for(const [character,trigger] of Object.entries(ids)) {
    for(const [attire,pose] of [["no clothing","backside"],["no clothes","ass"]]) {
      const shot={...moment,request:moment.request.replace("no clothing",attire).replace("backside",pose)};
      const config=identity(trigger);
      const plan=resolvePhotoPlan(character,shot);
      for(const prompt of [replicatePhotoPayload(preparePhotograph(character,shot,config,scene),schema).input.prompt,
          erikaPhotoPrediction(phonePhotoPrompt(shot,plan),config,true).input.prompt]) {
        assert.match(prompt,/Mirror selfie/);assert.match(prompt,/rear-facing/);assert.match(prompt,/She is completely naked/);
        assert.doesNotMatch(prompt,/slip|socks|purple coat|front-camera/i);
      }
    }
  }
});
