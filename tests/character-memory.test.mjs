import assert from "node:assert/strict";
import {test} from "node:test";
import {memoriesFromExperience,memoriesFromSharedExchange,memoriesFromTurn,rankCharacterMemories} from "../lib/character-memory.ts";
import {socialReplyContext} from "../lib/social-threads.ts";

test("a multi-day recollection stays with its owner until explicitly shared in a group",()=>{
  const privateTurn = {id:"day-one",status:"done",thread:"bella",speaker:"Bella",message:"I am planning a sapphire gift.",reply:"I will keep that in mind."};
  const sharedTurn = {id:"day-three",status:"done",thread:"group",speaker:"Mia",message:"I am bringing climbing shoes.",reply:"I can pick you up."};
  const memories = [...memoriesFromTurn(privateTurn),...memoriesFromTurn(sharedTurn),
    ...memoriesFromExperience("mia","day-two","Scheduled: library study."),
    ...memoriesFromSharedExchange("day-two",[{speaker:"Mia",text:"Group yoga sounds good."},{speaker:"Erika",text:"I agree."}])];
  assert.equal(memoriesFromTurn({...privateTurn,status:"pending"}).length,0);
  assert.match(rankCharacterMemories(memories,"bella","sapphire")[0].recollection,/sapphire/);
  assert.ok(!JSON.stringify(rankCharacterMemories(memories,"mia","sapphire")).includes("sapphire"));
  assert.ok(!JSON.stringify(rankCharacterMemories(memories,"bella","library")).includes("library"));
  const prompt = JSON.stringify(socialReplyContext("group","Bella",[],"Any plans?",undefined,rankCharacterMemories(memories,"bella","climbing sapphire")));
  assert.ok(prompt.includes("climbing shoes"));
  assert.ok(!prompt.includes("sapphire"));
  assert.deepEqual(rankCharacterMemories([...memories,...memories],"mia","climbing"),rankCharacterMemories(memories,"mia","climbing"));
});
