import assert from "node:assert/strict";
import {test} from "node:test";
import {pickSocialSpeaker,socialReplyContext} from "../lib/social-threads.ts";

test("multi-day direct and group history preserve who was present", () => {
  const turns = [
    {thread:"bella",speaker:"Bella",message:"Bella-only day one.",reply:"I remember the blue necklace.",status:"done"},
    {thread:"mia",speaker:"Mia",message:"Mia-only day two.",reply:"I remember the study group.",status:"done"},
    {thread:"group",speaker:"Mia",message:"Group day two.",reply:"We can all meet at noon.",status:"done"},
    {thread:"group",speaker:"Erika",message:"Pending secret.",reply:null,status:"pending"},
  ];
  for (const [thread,speaker,expected,excluded] of [
    ["bella","Bella","blue necklace",["study group","meet at noon"]],
    ["mia","Mia","study group",["blue necklace","meet at noon"]],
    ["group","Erika","meet at noon",["study group","blue necklace","Pending secret"]],
  ]) {
    const prompt = JSON.stringify(socialReplyContext(thread,speaker,turns,"What were we saying?"));
    assert.ok(prompt.includes(expected));
    for (const value of excluded) assert.ok(!prompt.includes(value));
  }
  assert.equal(pickSocialSpeaker("group","@Bella, are you free?","Erika"),"Bella");
  assert.equal(pickSocialSpeaker("group","Any ideas?","Bella",["Erika","Bella","Mia"],()=>0.4),"Bella");
  assert.equal(pickSocialSpeaker("mia","Bella, are you free?"),"Mia");
});

test("second group responder is bounded to explicitly multi-person turns",async()=>{
  const {secondGroupSpeaker,parseSocialReply}=await import("../lib/social-threads.ts");
  assert.equal(secondGroupSpeaker("Mia, how was class?","Mia"),undefined);
  assert.equal(secondGroupSpeaker("Erika and Mia: are you free?", "Erika"),"Mia");
  assert.equal(secondGroupSpeaker("Everyone, meet up later?","Mia",()=>0),"Erika");
  assert.equal(secondGroupSpeaker("Everyone, meet up later?","Mia",()=>0,["Mia","Bella"]),"Bella");
  assert.equal(secondGroupSpeaker("Everyone, meet up later?","Mia",()=>0,["Mia"]),undefined);
  assert.equal(parseSocialReply('{"reply":null}',"Goodnight").reply,null);
});
