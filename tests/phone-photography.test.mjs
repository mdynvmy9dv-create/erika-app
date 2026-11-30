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

test("explicit yoga pants or lingerie replace saved clothes in the submitted prompt",()=>{
  for (const [character,request] of [["erika","Send me a photo in yoga pants"],["mia","Can I get a lingerie photo?"]]) {
    const snap={...moment,request};
    const prompt=phonePhotoPrompt(snap,resolvePhotoPlan(character,snap));
    assert.ok(prompt.includes(request));
    assert.doesNotMatch(prompt,/White tee and jeans/);
  }
});

test("a rear-facing pose stays explicit when camera advice suggests a front selfie",()=>{
  const snap={...moment,request:"Send a photo from behind"};
  const plan=resolvePhotoPlan("bella",snap,{camera:"front",framing:"waist-up",subject:"character"});
  assert.equal(plan.pose,"rear-facing");
  assert.equal(plan.camera,"rear");
  assert.match(phonePhotoPrompt(snap,plan),/Subject pose: rear-facing/);
});

test("explicit face, side view and rear detail override undesired camera-plan suggestions",()=>{
  const suggested={camera:"front",framing:"wide",subject:"surroundings"};
  const face={...moment,request:"Can you send me a photo of your face?"};
  const facePlan=resolvePhotoPlan("bella",face,suggested);
  assert.equal(facePlan.subject,"character");
  assert.equal(facePlan.framing,"close");
  assert.match(phonePhotoPrompt(face,facePlan),/visible face in clear focus/);
  const rear={...moment,request:"Take a photo from the back"};
  assert.equal(resolvePhotoPlan("mia",rear,suggested).pose,"rear-facing");
  const side={...moment,request:"Show me a full-length side view in yoga pants"};
  const prompt=phonePhotoPrompt(side,resolvePhotoPlan("erika",side,suggested));
  assert.match(prompt,/Subject pose: side profile/);
  assert.match(prompt,/full-length framing/);
  assert.doesNotMatch(prompt,/White tee and jeans|Coffee break/);
});

test("standing in the current room does not retain a conflicting seated activity",()=>{
  const standing={...moment,request:"Can I see a standing mirror selfie in the kitchen?",activity:"Sitting down to have coffee"};
  const prompt=phonePhotoPrompt(standing,resolvePhotoPlan("mia",standing));
  assert.doesNotMatch(prompt,/Sitting down/);
  assert.match(prompt,/Apartment kitchen/);
  assert.match(prompt,/White tee and jeans/);
});

test("a candid request to face the camera keeps the explicit pose without suggesting an unposed action",()=>{
  const snap={...moment,request:"Take a candid waist-up poolside photo. Face the camera at eye level."};
  const plan=resolvePhotoPlan("mia",snap,{camera:"rear",framing:"wide",subject:"character"});
  assert.equal(plan.camera,"candid");
  assert.equal(plan.pose,"front-facing");
  assert.equal(plan.framing,"waist-up");
  const prompt=phonePhotoPrompt(snap,plan);
  assert.match(prompt,/Subject pose: front-facing/);
  assert.doesNotMatch(prompt,/unposed phone photo/);
});

test("full-length character framing explicitly keeps the head, feet and floor inside the frame",()=>{
  const snap={...moment,request:"Send a full-length poolside photo in a navy bikini"};
  const prompt=phonePhotoPrompt(snap,resolvePhotoPlan("erika",snap));
  assert.match(prompt,/full-length framing, with the entire head and both feet inside the frame/);
  assert.match(prompt,/ground visible below/);
});
