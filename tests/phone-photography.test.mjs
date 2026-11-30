import assert from "node:assert/strict";
import test from "node:test";
import {phonePhotoPrompt,resolvePhotoPlan,parsePhotoPlan} from "../lib/phone-photography.ts";
import {grok43Reservation,ticksPerCent} from "../lib/grok-staging.ts";
import {erikaPhotoPrediction} from "../lib/erika-photo.ts";
import {conversationEvaluation} from "../lib/conversation-evaluation.ts";

const moment={request:"",activity:"Coffee break",location:"Apartment kitchen",outfit:"White tee and jeans"};
test("explicit gym outfit mirror request wins over a suggested scene photo",()=>{
  const request={...moment,request:"Send me a full-body mirror selfie in gym clothes"};
  const plan=resolvePhotoPlan("erika",request,{camera:"rear",framing:"wide",subject:"surroundings"});
  assert.deepEqual(plan,{camera:"mirror",framing:"full-length",subject:"character"});
  assert.match(phonePhotoPrompt(request,plan),/trainers/);
  assert.doesNotMatch(phonePhotoPrompt(request,plan),/White tee|studio|glamour/i);
});
test("surroundings skip wardrobe, person directions and the identity trigger",()=>{
  const request={...moment,request:"Just the room, no people"};
  const plan=resolvePhotoPlan("mia",request);
  const prompt=phonePhotoPrompt(request,plan);
  assert.match(prompt,/no person/);
  assert.doesNotMatch(prompt,/White tee/);
  assert.doesNotMatch(erikaPhotoPrediction(prompt,undefined,true,false).input.prompt,/ERIKAFINAL/);
  assert.equal(parsePhotoPlan({camera:"invalid",framing:"wide",subject:"character"}),undefined);
});
test("Grok estimate conservatively scales with input and output, without a cent minimum",()=>{
  const message=[{role:"user",content:"Hey"}];
  const short=grok43Reservation(message,100);
  assert.ok(short>0 && short<ticksPerCent);
  assert.ok(grok43Reservation(message,200)>short);
  assert.ok(grok43Reservation([{...message[0],content:"é".repeat(500)}],100)>short);
});
test("evaluation supplies 30 distinct multi-turn fixtures per character",()=>{
  for (const character of ["erika","bella","mia"]) {
    const turns=Array.from({length:30},(_,index)=>conversationEvaluation(character+"-"+String(index+1).padStart(2,"0")));
    assert.ok(turns.every(item=>item.length===4));
    assert.equal(new Set(turns.map(item=>item[3].content)).size,30);
  }
  assert.equal(conversationEvaluation("erika-31"),undefined);
});

test("camera fallback uses character habits and never assumes a friend is present",()=>{
  assert.equal(resolvePhotoPlan("erika",{...moment,activity:"Gym workout"}).camera,"mirror");
  assert.equal(resolvePhotoPlan("mia",moment).framing,"close");
  assert.equal(resolvePhotoPlan("bella",{...moment,activity:"Lunch with friends"}).camera,"friend");
  assert.equal(resolvePhotoPlan("bella",moment,{camera:"friend",framing:"waist-up",subject:"character"}).camera,"front");
});
test("a request naming the current room keeps its established surroundings",()=>{
  const snap={...moment,request:"Selfie in your kitchen",location:"Kitchen with oak cabinets"};
  assert.match(phonePhotoPrompt(snap,resolvePhotoPlan("erika",snap)),/oak cabinets/);
  const moved={...snap,request:"Selfie at the park"};
  assert.doesNotMatch(phonePhotoPrompt(moved,resolvePhotoPlan("erika",moved)),/oak cabinets|Coffee break/);
});
