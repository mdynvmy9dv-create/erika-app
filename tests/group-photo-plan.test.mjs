import assert from "node:assert/strict";
import {test} from "node:test";
import {planGroupPhoto} from "../lib/group-photo-plan.ts";

const person=(character,version)=>({character,identity:{version,model:"fixture/"+character,trigger:character.toUpperCase(),parameters:{},label:"Fixture"}});
test("group plan isolates approved identities for two or three subjects without a render",()=>{
  const erika=person("erika","1"),bella=person("bella","2"),mia=person("mia","3");
  const pair=planGroupPhoto([erika,bella],"Same lighting, full-body view.");
  assert.deepEqual(pair.passes.map(pass=>pass.position),["left","right"]);
  assert.deepEqual(pair.passes.map(pass=>pass.identity.version),["1","2"]);
  assert.equal(pair.renderEnabled,false);
  assert.equal(pair.passes[0].region.right,pair.passes[1].region.left);
  const three=planGroupPhoto([mia,bella,erika],"Same studio");
  assert.deepEqual(three.passes.map(pass=>[pass.character,pass.position]),[["mia","left"],["bella","center"],["erika","right"]]);
  assert.ok(three.passes.every(pass=>pass.preserveOutsideMask));
  assert.throws(()=>planGroupPhoto([erika,bella,{...mia,identity:null}],"Studio"),/mia has no approved identity/);
  assert.throws(()=>planGroupPhoto([erika,person("bella","1")],"Studio"),/different identity version/);
});
