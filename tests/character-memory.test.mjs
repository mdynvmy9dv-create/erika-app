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

test("specific private recall can retrieve evidence outside the recent window",async t=>{
  const {recallCharacter}=await import("../lib/character-memory.ts");
  const env={SUPABASE_URL:"https://memory.fixture",SUPABASE_SECRET_KEY:"sb_secret_fixture"};
  for(const [key,value] of Object.entries(env)){
    const prior=process.env[key];process.env[key]=value;
    t.after(()=>{if(prior===undefined)delete process.env[key];else process.env[key]=prior;});
  }
  const paths=[];
  t.mock.method(globalThis,"fetch",async url=>{
    const params=new URL(url).searchParams;paths.push(params);
    assert.equal(params.get("character_id"),"eq.erika");
    assert.equal(params.get("superseded_at"),"is.null");
    if(params.get("limit")==="80")return Response.json([{character_id:"erika",source_type:"direct",recollection:"Alex said: What was my favorite trail again?"}]);
    assert.equal(params.get("and"),"(recollection.ilike.*favorite*,recollection.ilike.*trail*)");
    return Response.json([{character_id:"erika",source_type:"direct",fingerprint:"recollection",recollection:"My favorite trail is Wildwood."}]);
  });
  assert.match((await recallCharacter("erika","What was my favorite trail again?"))[0].recollection,/Wildwood/);
  assert.equal(paths.length,2);
});

test("a later explicit correction to the same topic wins recall even when older wording matches",()=>{
  const row=(claim)=>({character_id:"erika",source_type:"direct",source_key:claim,
    fingerprint:"explicit-fact",recollection:"Alex stated: "+claim+" (topic summary: breakfast music)."});
  const ranked=rankCharacterMemories([row("I prefer silence now."),row("I prefer music.")],"erika","Remember my breakfast music?");
  assert.equal(ranked.length,1);
  assert.match(ranked[0].recollection,/silence now/);
});
