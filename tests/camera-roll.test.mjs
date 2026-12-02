import assert from "node:assert/strict";
import test from "node:test";
import {photoRoute,fallbackSpec,composeFlux,enforceRequestedFigure} from "../lib/photography/visual-spec.ts";
export const examples=[
  ["Campus Courtyard","After class","Send me a picture of you in some sexy, lace, black lingerie, laying in bed","camera_roll_saved","propped_timer_candid"],
  ["Campus Courtyard","After class","Go to the bathroom and send me a picture of you in that outfit, your booty visible","camera_roll_saved","counter_or_bedside_eye_level"],
  ["Bedroom","At home","take off your top, lay on your stomach on the bed looking back at me","live_in_moment","pillow_height_timer"],
  ["Kitchen","Kneading dough with both hands","Show me what you are doing right now","live_in_moment","propped_timer_candid"]
];
for(const [location,activity,request,mode,camera] of examples) test("camera roll: "+camera+" at "+location+" during "+activity,()=>{
  const moment={location,activity,request,outfit:"a cotton tee and blue jeans",hour:16};
  const route=photoRoute("mia",moment);
  const spec=fallbackSpec("mia",route.target);
  const prompt=composeFlux("MIAV1",spec);
  assert.equal(route.mode,mode);assert.equal(spec.camera_mode,camera);
  assert.ok(prompt.startsWith("MIAV1, a young woman"));assert.doesNotMatch(prompt,/campus|brick|library|courtyard|send me|go to|show me|requested details:|subject pose:|setting:/i);
  if(mode==="camera_roll_saved") assert.match(route.photo_framing,/Campus Courtyard/);
  if(request.includes("lingerie")) assert.match(prompt,/black lace lingerie/);
  if(request.includes("booty")) {assert.match(prompt,/bathroom/);assert.equal(spec.orientation,"rear_facing");}
  if(request.includes("stomach")) {assert.equal(spec.orientation,"rear_over_shoulder");assert.match(prompt,/bare back and shoulders/);}
  assert.ok(prompt.split(/\s+/).length>=60 && prompt.split(/\s+/).length<=165);
});


test("front selfie preserves targeted exposure and leaves the device outside the frame",()=>{
  const target={request:"Send me a picture of your bare breasts",location:"Bedroom",outfit:"White bikini",activity:"At home",hour:16};
  const prompt=composeFlux("MIAV1",fallbackSpec("mia",target));
  assert.match(prompt,/topless with bare breasts and nipples visible/);
  assert.match(prompt,/phone out of frame/);
  assert.doesNotMatch(prompt,/holds the phone|bikini/i);
});


test("both model drafts and fallback retain requested posture and exposure",()=>{
  for(const [request,pose,attire] of [
    ["Send me a picture of you bent over naked",/torso hinged forward horizontally/,/completely naked wearing no clothing, no bikini, and no underwear/],
    ["butt naked",null,/completely naked/],["on all fours naked",/hands and knees/,/bare buttocks/],
    ["topless kneeling",/kneeling upright/,/bare breasts/],["no panties booty visible",null,/bare buttocks/]
  ]) {
    const moment={request,location:"Bedroom",outfit:"Bikini",activity:"At home",hour:16};
    const base=fallbackSpec("erika",moment);
    for(const spec of [base,enforceRequestedFigure(moment,{...base,pose_and_expression:"She stands comfortably",attire_and_anatomy:"She wears a bikini"})]) {
      const prompt=composeFlux("ERIKAV2",spec);
      assert.match(prompt,attire);
      if(pose){assert.match(prompt,pose);assert.doesNotMatch(prompt,/stands comfortably|waist-up/i);}
    }
  }
});

test("extraction preserves the composition after a successful draft and an unavailable draft",async t=>{
  const {extractVisualSpec}=await import("../lib/photography/visual-spec.ts");
  const input={request:"Send me a picture of you bent over naked",location:"Bedroom",activity:"At home",outfit:"Bikini",hour:16};
  const env={SUPABASE_URL:"https://db.fixture",SUPABASE_SERVICE_ROLE_KEY:"fixture",XAI_API_KEY:"fixture"};
  const old={...process.env};
  Object.assign(process.env,env);
  t.after(()=>{for(const key of Object.keys(env)) if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];});
  let refuse=false;
  t.mock.method(globalThis,"fetch",async url=>{
    if(url.includes("erika_model_routes"))return Response.json([]);
    if(url.includes("/rpc/"))return Response.json(true);
    assert.equal(new URL(url).hostname,"api.x.ai");
    const draft={...fallbackSpec("erika",input),pose_and_expression:"She stands comfortably",attire_and_anatomy:"She wears a bikini"};
    return Response.json({choices:[{message:refuse?{refusal:"fixture refusal"}:{content:JSON.stringify(draft)}}]});
  });
  for(refuse of [false,true]){
    let source;
    const spec=await extractVisualSpec("erika",input,"fixture",value=>{source=value;});
    assert.equal(source,refuse?"router_error":"grok");
    const prompt=composeFlux("ERIKAV2",spec);
    assert.match(prompt,/torso hinged forward horizontally/);
    assert.match(prompt,/bare buttocks and upper thighs clearly visible/);
    assert.doesNotMatch(prompt,/stands comfortably|waist-up/);
  }
});
