import assert from "node:assert/strict";
import test from "node:test";
import {photoRoute,fallbackSpec,composeFlux} from "../lib/photography/visual-spec.ts";
export const examples=[
  ["Campus Courtyard","After class","Send me a picture of you in some sexy, lace, black lingerie, laying in bed","camera_roll_saved","propped_timer_candid"],
  ["Campus Courtyard","After class","Go to the bathroom and send me a picture of you in that outfit, your booty visible","camera_roll_saved","propped_timer_candid"],
  ["Bedroom","At home","take off your top, lay on your stomach on the bed looking back at me","live_in_moment","propped_timer_candid"],
  ["Kitchen","Kneading dough with both hands","Show me what you are doing right now","live_in_moment","propped_timer_candid"]
];
for(const [location,activity,request,mode,camera] of examples) test("camera roll: "+camera+" at "+location+" during "+activity,()=>{
  const moment={location,activity,request,outfit:"a cotton tee and blue jeans",hour:16};
  const route=photoRoute("mia",moment);
  const spec=fallbackSpec("mia",route.target);
  const prompt=composeFlux("MIAV1",spec);
  assert.equal(route.mode,mode);assert.equal(spec.camera_mode,camera);
  assert.ok(prompt.startsWith("MIAV1."));assert.doesNotMatch(prompt,/campus|brick|library|courtyard|send me|go to|show me|requested details:|subject pose:|setting:/i);
  if(mode==="camera_roll_saved") assert.match(route.photo_framing,/Campus Courtyard/);
  if(request.includes("lingerie")) assert.match(prompt,/black lace lingerie/);
  if(request.includes("booty")) {assert.match(prompt,/bathroom/);assert.equal(spec.orientation,"rear_facing");}
  if(request.includes("stomach")) {assert.equal(spec.orientation,"rear_over_shoulder");assert.match(prompt,/bare back and shoulders/);}
  assert.ok(prompt.split(/\s+/).length>=60 && prompt.split(/\s+/).length<=95);
});


test("front selfie preserves targeted exposure and leaves the device outside the frame",()=>{
  const target={request:"Send me a picture of your bare breasts",location:"Bedroom",outfit:"White bikini",activity:"At home",hour:16};
  const prompt=composeFlux("MIAV1",fallbackSpec("mia",target));
  assert.match(prompt,/topless with bare breasts and nipples visible/);
  assert.match(prompt,/phone out of frame/);
  assert.doesNotMatch(prompt,/holds the phone|bikini|unclothed/i);
});
