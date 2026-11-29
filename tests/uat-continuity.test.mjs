import assert from "node:assert/strict";
import {test} from "node:test";
import {requestedPhotoScene} from "../lib/photo-scene.ts";
import {conversationPlan} from "../lib/conversation-plan.ts";
import {knownWorldEntries} from "../lib/shared-world.ts";

test("mocked gym outfit request omits the prior street outfit while retaining bedroom details",()=>{
  const prompt = requestedPhotoScene("Send me a picture wearing gym clothes","",null,
    {name:"Bedroom",description:"Oak headboard, off-white bedding"});
  assert.match(prompt,/athletic top/);
  assert.match(prompt,/Oak headboard/);
  const gym = requestedPhotoScene("Send me a mirror selfie wearing gym clothes at the gym","",
    {description:"Olive shirt, black jeans, boots, white cap"},{name:"Bedroom",description:"Oak headboard"});
  assert.doesNotMatch(gym,/black jeans|headboard|white cap/);
});

test("grounded hiking acceptance yields a private confirmed event, without recording attendance",()=>{
  const id = "f5494b1b-b11a-41e9-a317-e36476f5f8a7";
  const now = new Date("2026-11-29T19:00:00Z");
  const invitation = "Want to go hiking together this afternoon?";
  const acceptance = "Yeah babe let’s go around 2.";
  const input = {title:"Hiking",detail:"Erika plans to bring snacks and a sketchbook.",invitation,acceptance,starts_at:"2026-11-29T14:00:00-08:00"};
  const confirmed = conversationPlan(input,id,"erika",[acceptance],[invitation],now);
  assert.equal(confirmed?.state,"confirmed");
  assert.equal(confirmed?.rsvps.alex,"accepted");
  assert.equal(knownWorldEntries([confirmed],["bella"]).length,0);
  assert.equal(conversationPlan(input,id,"erika",["Maybe"],[invitation],now)?.state,"proposed");
  assert.equal(conversationPlan(input,id,"erika",[acceptance],[],now),undefined);
});

test("the 2 PM hike is not confirmed by quoting the affirmative half of a refusal",()=>{
  const id="f5494b1b-b11a-41e9-a317-e36476f5f8a7";
  const invitation="Want to go hiking together this afternoon?";
  const input={title:"Hiking",detail:"Erika plans to bring snacks.",invitation,acceptance:"Yeah babe",
    starts_at:"2026-11-29T14:00:00-08:00"};
  const response=conversationPlan(input,id,"erika",["Yeah babe, I can’t go."],[invitation],new Date("2026-11-29T19:00:00Z"));
  assert.equal(response?.state,"proposed");
  assert.equal(response?.rsvps.alex,undefined);
});

test("gym prompts specify trainers even in a specific leggings request",()=>{
  const prompt=requestedPhotoScene("Send me a gym clothes pic in blue leggings","",{description:"Plush boots",occasion:"casual"});
  assert.match(prompt,/athletic trainers/);
  assert.doesNotMatch(prompt,/Continuity outfit/);
});
