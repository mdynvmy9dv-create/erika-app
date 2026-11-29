import assert from "node:assert/strict";
import {test} from "node:test";
import {planGroupPhoto} from "../lib/group-photo-plan.ts";

const person=(character,version)=>({character,identity:{version,model:"fixture/"+character,trigger:character.toUpperCase(),parameters:{},label:"Fixture"}});
test("group plan isolates approved identities for two or three subjects without a render",()=>{
  const erika=person("erika","1"),bella=person("bella","2"),mia=person("mia","3");
  const pair=planGroupPhoto([erika,bella],"Same lighting, full-body view.");
  assert.deepEqual(pair.passes.map(pass=>pass.position),["left","right"]);
  assert.deepEqual(pair.passes.map(pass=>pass.identity.version),["1","2"]);
  assert.equal(pair.renderEnabled,false);
  assert.equal(pair.passes[0].region.right,pair.passes[1].region.left);
  const three=planGroupPhoto([mia,bella,erika],"Same studio");
  assert.deepEqual(three.passes.map(pass=>[pass.character,pass.position]),[["mia","left"],["bella","center"],["erika","right"]]);
  assert.ok(three.passes.every(pass=>pass.preserveOutsideMask));
  assert.throws(()=>planGroupPhoto([erika,bella,{...mia,identity:null}],"Studio"),/mia has no approved identity/);
  assert.throws(()=>planGroupPhoto([erika,person("bella","1")],"Studio"),/different identity version/);
});

test("Mia’s requested settings keep a distinct trigger and omit fixed seed or extra LoRA",async()=>{
  const {erikaPhotoPrediction,parsePhotoConfig}=await import("../lib/erika-photo.ts");
  const config=parsePhotoConfig({
    model:"owner/mia-v1",version:"d".repeat(64),trigger:"MIAV1",label:"Mia",parameters:{
      model:"dev",lora_scale:1,guidance_scale:3.5,num_inference_steps:28,aspect_ratio:"9:16",
      megapixels:"1",num_outputs:1,output_format:"jpg",output_quality:80,prompt_strength:0.8,go_fast:false,disable_safety_checker:false,
    },
  });
  assert.ok(config);
  const prediction=erikaPhotoPrediction("Candid solo portrait",config);
  assert.match(prediction.input.prompt,/^MIAV1,/);
  assert.equal(prediction.input.output_format,"jpg");
  assert.equal(prediction.input.megapixels,"1");
  assert.equal(prediction.input.disable_safety_checker,false);
  assert.ok(!("seed" in prediction.input) && !("extra_lora" in prediction.input));
});
