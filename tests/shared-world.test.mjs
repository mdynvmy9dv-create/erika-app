import assert from "node:assert/strict";
import {test} from "node:test";
import {calendarConflicts,groupAudience,knownWorldEntries,validWorldEntry} from "../lib/shared-world.ts";

const vacation = {
  id:"0c4cf343-7461-4ca0-b353-50aceafdbcbd",revision:1,kind:"event",title:"Cabo vacation",
  detail:"Alex and Erika are discussing a getaway.",state:"proposed",audience:["alex","erika"],participants:["alex","erika","bella","mia"],
  starts_at:"2026-12-05T18:00:00Z",ends_at:"2026-12-08T18:00:00Z",source:"Fictional scenario",
};
const shared={...vacation,revision:2,state:"confirmed",audience:groupAudience};
const shifted={...shared,revision:3,starts_at:"2026-12-07T18:00:00Z",ends_at:"2026-12-10T18:00:00Z"};
const surprise={...vacation,id:"e43d9b77-b180-4722-977d-a711fbbb2594",kind:"commitment",title:"Pick up a surprise gift",audience:["bella"],participants:["bella"],state:"confirmed"};

test("multi-day Cabo planning preserves private and common knowledge across announcements and rescheduling",()=>{
  assert.equal(validWorldEntry(vacation),true);
  assert.equal(knownWorldEntries([vacation],["bella"]).length,0);
  assert.equal(knownWorldEntries([vacation],["mia"]).length,0);
  assert.equal(knownWorldEntries([vacation],["alex","erika"])[0].state,"proposed");
  assert.equal(knownWorldEntries([vacation,shared],groupAudience)[0].state,"confirmed");
  assert.deepEqual(calendarConflicts([surprise],shared).map(row=>row.id),[surprise.id]);
  const finished={...surprise,revision:2,state:"completed"};
  const history=[vacation,shared,shifted,surprise,finished];
  assert.equal(knownWorldEntries(history,groupAudience)[0].starts_at,shifted.starts_at);
  assert.equal(knownWorldEntries(history,groupAudience).some(row=>row.id===surprise.id),false);
  assert.equal(knownWorldEntries(history,["bella"]).find(row=>row.id===surprise.id).state,"completed");
  assert.equal(history[0].starts_at,vacation.starts_at);
  const confidentialRevision={...shifted,revision:4,detail:"Private follow-up",audience:["alex","erika"]};
  assert.deepEqual(knownWorldEntries([...history,confidentialRevision],["mia"]),[]);
  assert.equal(validWorldEntry({...vacation,ends_at:"2026-12-01T18:00:00Z"}),false);
  assert.equal(validWorldEntry({...vacation,audience:["bella","bella"]}),false);
});
