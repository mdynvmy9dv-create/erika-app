import assert from "node:assert/strict";
import {test} from "node:test";
import {photoParameters,summarizePhotoSchema} from "../lib/replicate-photo-schema.ts";

test("reports the schema default and explicit checker setting independently",()=>{
  const schema={disable_safety_checker:{type:"boolean",default:false},guidance_scale:{type:"number",default:3}};
  const inherited=summarizePhotoSchema({parameters:{guidance_scale:3.5}},schema);
  assert.deepEqual(inherited.checker,{supported:true,parameter:"disable_safety_checker",values:[false,true],
    default:"enabled",application:"inherited",effective:"enabled"});
  assert.equal(inherited.effectiveParameters.guidance_scale,3.5);
  assert.equal(summarizePhotoSchema({parameters:{disable_safety_checker:true}},schema).checker.effective,"disabled");
  assert.equal(summarizePhotoSchema({parameters:{disable_safety_checker:false}},schema).checker.application,"enabled");
  assert.equal(summarizePhotoSchema({parameters:{}},undefined).checker.effective,"unknown");
  assert.equal(summarizePhotoSchema({parameters:{}},{}).checker.supported,false);
});

test("owner diagnostic parameter exports omit raw prompts and credentials",()=>{
  assert.deepEqual(photoParameters({prompt:"private",token:"secret",disable_safety_checker:false}),{disable_safety_checker:false});
});
