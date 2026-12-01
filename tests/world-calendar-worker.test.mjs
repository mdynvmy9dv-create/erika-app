import assert from "node:assert/strict";
import {test} from "node:test";
import {advanceWorldRecords,invitationRevision,recurringOccurrence} from "../lib/world-calendar-worker.ts";
import {knownWorldEntries} from "../lib/shared-world.ts";
import {clothingActivity} from "../lib/wardrobe-routine.ts";
import {socialReplyContext} from "../lib/social-threads.ts";

const plan={id:"c4c26647-2728-44f5-85f0-23848f6dcb38",revision:1,kind:"event",title:"Cabo",detail:"Pack by Thursday.",
  state:"proposed",audience:["alex","erika"],participants:["alex","erika","bella","mia"],organizer:"erika",
  rsvps:{alex:"accepted",erika:"accepted"},starts_at:"2026-12-03T20:00:00Z",ends_at:"2026-12-06T20:00:00Z",source:"Fixture"};
test("multi-day private plans, invitations, wardrobe and commitments advance without revealing private records",async()=>{
  const records=new Map([[plan.id,plan]]);
  const posts=new Map();
  const append=async entry=>{
    const current=records.get(entry.id);
    if((current?.revision??0)!==entry.revision) return [];
    records.set(entry.id,{...entry,revision:entry.revision+1});
    return [records.get(entry.id)];
  };
  const ops={append,invitationPolicy:{willingness:async()=>({decision:"accept"})},publish:async (entry,message)=>{posts.set(entry.id+message,message);return true;}};
  const date=new Date("2026-11-30T19:00Z");
  assert.equal(await invitationRevision(plan,[plan],date),null);
  assert.equal(knownWorldEntries([...records.values()],["mia"]).length,0);
  await append({...plan,audience:["alex","erika","bella","mia"]});
  const surprise={...plan,id:"b9197066-cd84-4e1f-9f27-2de37ed83dd2",revision:0,title:"Private gift",kind:"commitment",
    audience:["bella"],organizer:"bella",participants:["bella"],rsvps:{bella:"accepted"},state:"confirmed",starts_at:"2026-12-01T20:00:00Z",ends_at:"2026-12-01T21:00:00Z"};
  await append(surprise);
  await advanceWorldRecords([...records.values()],date,ops,true);
  assert.equal(records.get(plan.id).state,"confirmed");
  assert.equal(records.get(plan.id).rsvps.mia,"accepted");
  const moved={...records.get(plan.id),starts_at:"2026-12-04T20:00:00Z",ends_at:"2026-12-07T20:00:00Z"};
  await append(moved);
  const followup={...surprise,id:"b67fee36-d379-4885-835c-ff29727efc6d",title:"Send packing checklist",action:"send_follow_up",
    audience:["bella","alex"],starts_at:"2026-12-04T19:30:00Z",ends_at:null};
  await append(followup);
  await advanceWorldRecords([...records.values()],new Date("2026-12-04T20:00Z"),ops,true);
  assert.equal(records.get(followup.id).state,"completed");
  assert.equal(posts.size,1);
  assert.equal(clothingActivity(new Date("2026-12-04T20:00Z")).occasion,"work");
  assert.equal(clothingActivity(new Date("2026-12-05T00:00Z")).occasion,"gym");
  await append({...records.get(plan.id),state:"completed"});
  await advanceWorldRecords([...records.values()],new Date("2026-12-08T20:00Z"),ops,true);
  assert.ok([...records.values()].some(item=>item.kind==="experience" && item.title==="Cabo"));
  const group=knownWorldEntries([...records.values()],["alex","erika","bella","mia"]);
  const context=socialReplyContext("group","Mia",[],"What happened while I was away?","2026-12-08",[],[],group);
  assert.match(JSON.stringify(context),/Cabo/);
  assert.doesNotMatch(JSON.stringify(context),/Private gift|Send packing checklist/);
});
test("recurrence stays at the same Portland wall time over a DST transition",()=>{
  const weekly={...plan,state:"confirmed",repeat_interval:"weekly",starts_at:"2026-10-31T17:00:00Z",ends_at:"2026-10-31T18:00:00Z"};
  assert.deepEqual(recurringOccurrence(weekly,new Date("2026-11-01T18:00:00Z")),
    {from:"2026-11-07T18:00:00.000Z",to:"2026-11-07T19:00:00.000Z"});
});

test("willingness is independent of availability and never decides for the owner",async()=>{
  const now=new Date("2026-11-30T19:00Z");
  const invite={...plan,audience:["alex","bella","erika","mia"],rsvps:{erika:"accepted"}};
  const asked=[];
  const policy={willingness:async input=>{
    asked.push(input.person);
    return input.person==="bella" ? {decision:"decline"} :
      {decision:"counter_propose",starts_at:"2026-12-08T20:00:00Z",ends_at:"2026-12-08T21:00:00Z"};
  }};
  const result=await invitationRevision(invite,[invite],now,policy);
  assert.deepEqual(asked,["bella","mia"]);
  assert.deepEqual(result.rsvps,{erika:"accepted",bella:"declined",mia:{
    decision:"counter_propose",starts_at:"2026-12-08T20:00:00Z",ends_at:"2026-12-08T21:00:00Z"}});
  assert.equal(result.state,"proposed");
});

test("a hard conflict skips inference and simulated unaffordability stays pluggable",async()=>{
  const now=new Date("2026-11-30T19:00Z");
  const invite={...plan,audience:["alex","bella","erika","mia"]};
  const conflict={...plan,id:"ef7521bf-ea37-46e4-85c7-6f13bbedbb41",state:"current",
    audience:["bella"],participants:["bella"],rsvps:{},organizer:"bella"};
  const result=await invitationRevision(invite,[invite,conflict],now,{
    affordability:async()=> "unaffordable",
    willingness:async()=>assert.fail("infeasible invitations cannot use the model"),
  });
  assert.equal(result.rsvps.bella,"declined");
  assert.equal(result.rsvps.mia,"declined");
  assert.equal(result.rsvps.alex,"accepted");
});

test("deferrals remain proposed and provider failure does not imply consent",async()=>{
  const now=new Date("2026-11-30T19:00Z");
  const invite={...plan,audience:["alex","erika","bella","mia"]};
  const result=await invitationRevision(invite,[invite],now,{willingness:async({person})=>{
    if (person==="mia") throw Error("provider unavailable");
    return {decision:"tentative_defer"};
  }});
  assert.equal(result.rsvps.bella,"tentative_defer");
  assert.equal(result.rsvps.mia,undefined);
  assert.equal(result.state,"proposed");
});
