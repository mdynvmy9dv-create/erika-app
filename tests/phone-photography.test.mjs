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
  assert.throws(()=>phonePhotoPrompt(moved,resolvePhotoPlan("erika",moved)),/archive lookup/);
});

test("explicit yoga pants or lingerie replace saved clothes in the submitted prompt",()=>{
  for (const [character,request] of [["erika","Send me a photo in yoga pants"],["mia","Can I get a lingerie photo?"]]) {
    const snap={...moment,request};
    const prompt=phonePhotoPrompt(snap,resolvePhotoPlan(character,snap));
    assert.match(prompt,character==="erika"?/yoga pants/i:/lingerie/i);
    assert.ok(!prompt.includes(request));
    assert.doesNotMatch(prompt,/White tee and jeans/);
  }
});

test("a rear-facing pose stays explicit when camera advice suggests a front selfie",()=>{
  const snap={...moment,request:"Send a photo from behind"};
  const plan=resolvePhotoPlan("bella",snap,{camera:"front",framing:"waist-up",subject:"character"});
  assert.equal(plan.pose,"rear-facing");
  assert.equal(plan.camera,"rear");
  assert.match(phonePhotoPrompt(snap,plan),/She is rear-facing/);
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
  assert.match(prompt,/She is side profile/);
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
  const snap={...moment,location:"Poolside",request:"Take a candid waist-up poolside photo. Face the camera at eye level."};
  const plan=resolvePhotoPlan("mia",snap,{camera:"rear",framing:"wide",subject:"character"});
  assert.equal(plan.camera,"candid");
  assert.equal(plan.pose,"front-facing");
  assert.equal(plan.framing,"waist-up");
  const prompt=phonePhotoPrompt(snap,plan);
  assert.match(prompt,/She is front-facing/);
  assert.doesNotMatch(prompt,/unposed phone photo/);
});

test("full-length character framing explicitly keeps the head, feet and floor inside the frame",()=>{
  const snap={...moment,location:"Poolside",request:"Send a full-length poolside photo in a navy bikini"};
  const prompt=phonePhotoPrompt(snap,resolvePhotoPlan("erika",snap));
  assert.match(prompt,/full-length framing, with the entire head and both feet inside the frame/);
  assert.match(prompt,/ground visible below/);
});

test("a campus request for a private indoor scene cannot reach live composition",()=>{
  for(const request of ["Send me a picture of you in black lace laying in bed","Go to the bathroom and send me a picture of you in black lace"]) {
    const shot={...moment,location:"Campus courtyard",request};
    assert.throws(()=>phonePhotoPrompt(shot,resolvePhotoPlan("mia",shot)),/archive lookup/);
    const home={...shot,location:request.includes("bathroom")?"Bathroom":"Bedroom"};
    const prose=phonePhotoPrompt(home,resolvePhotoPlan("mia",home));
    assert.match(prose,/black lace/i);
    assert.doesNotMatch(prose,/send me|picture of you|go to|requested details:|subject pose:|setting:|relaxed framing/i);
    assert.match(prose,/\. [A-Z]/);
  }
});
test("hands-busy activity and full-length pose override a suggested handheld selfie",()=>{
  for(const request of ["Photo while cooking","Full-length photo from behind"]) {
    const shot={...moment,activity:"Cooking",request};
    const prose=phonePhotoPrompt(shot,resolvePhotoPlan("mia",shot,{camera:"front",framing:"full-length",subject:"character"}));
    assert.doesNotMatch(prose,/front-camera|arm’s length/i);
  }
});

test("empty private archive returns current location without reserving or generating",async t=>{
  const {resolveArchivedPhoto}=await import("../lib/photography/archive.ts");
  t.mock.method(globalThis,"fetch",async url=>{
    const query=new URL(url);
    assert.equal(query.pathname,"/rest/v1/erika_requested_photos");
    assert.equal(query.searchParams.get("thread"),"eq.mia");
    assert.equal(query.searchParams.get("comparison_label"),"is.null");
    return Response.json([]);
  });
  const old=[process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY];
  process.env.SUPABASE_URL="https://fixture.invalid";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  try {
    const result=await resolveArchivedPhoto("mia","test",{...moment,location:"Campus courtyard",request:"Photo in bed"});
    assert.equal(result.image,null);
    assert.match(result.reply,/Campus courtyard/);
  } finally {
    for(const [i,key] of ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY"].entries())
      if(old[i]===undefined) delete process.env[key]; else process.env[key]=old[i];
  }
});

test("only a willing archive decision can attach the matching private image",async t=>{
  const {resolveArchivedPhoto}=await import("../lib/photography/archive.ts");
  const shot={...moment,request:"mirror selfie",location:"Bedroom"};
  const row={id:"fixture",capture_context:shot,image_path:"/api/photos/saved.jpg"};
  t.mock.method(globalThis,"fetch",async ()=>Response.json([row]));
  const keys=["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY"];
  const old=keys.map(k=>process.env[k]);
  process.env.SUPABASE_URL="https://fixture.invalid";process.env.SUPABASE_SERVICE_ROLE_KEY="fixture";
  try {
    for(const index of [null,0,9]) {
      const result=await resolveArchivedPhoto("mia","fixture",{...moment,request:"Photo in bed"},async()=>JSON.stringify({index}));
      assert.equal(result.image,index===0?row.image_path:null);
    }
  } finally {
    keys.forEach((key,i)=>{if(old[i]===undefined) delete process.env[key];else process.env[key]=old[i];});
  }
});

test("fallback submission keeps exclusions even when the saved outfit includes both garments",()=>{
  const shot={...moment,request:"Photo without wearing a shirt or bra",outfit:"White shirt and bra"};
  const plan=resolvePhotoPlan("mia",shot);
  const result=erikaPhotoPrediction(phonePhotoPrompt(shot,plan),undefined,true,true);
  assert.match(result.input.prompt,/without shirt or bra/);
  assert.doesNotMatch(result.input.prompt,/She wears|white shirt/i);
});
