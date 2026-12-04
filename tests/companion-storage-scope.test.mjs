import assert from "node:assert/strict";
import {test} from "node:test";
import {companionRpc,withCompanionStorage} from "../lib/companion-storage.ts";

test("concurrent runs retain their own storage and nested scopes restore the parent",async()=>{
  const read=()=>companionRpc("fixture",{id:1});
  const adapter=tag=>async(path,options)=>{
    assert.equal(path,"rpc/fixture");
    assert.deepEqual(JSON.parse(options.body),{id:1});
    await Promise.resolve();
    return tag;
  };
  assert.deepEqual(await Promise.all([
    withCompanionStorage(adapter("outer"),async()=>[
      await read(),
      await withCompanionStorage(adapter("inner"),read),
      await read(),
    ]),
    withCompanionStorage(adapter("other"),read),
  ]),[["outer","inner","outer"],"other"]);
});

test("observer adapter binds RPCs to its connection and rejects unsupported operations",async()=>{
  const {withObserverStorage}=await import("../scripts/staging/observer-storage.mjs");
  const connection={query:async(sql,args)=>{
    assert.equal(sql,"select * from public.erika_read_thread_emotions(scope => $1,actor => $2,target => $3)");
    assert.deepEqual(args,["main","erika","alex"]);
    return {rows:[{emotion:"happiness",intensity:40}]};
  }};
  await withObserverStorage(connection,async()=>{
    assert.deepEqual(await companionRpc("erika_read_thread_emotions",{scope:"main",actor:"erika",target:"alex"}),[{emotion:"happiness",intensity:40}]);
    await assert.rejects(companionRpc("erika_reserve_text",{}),/Unsupported observer storage/);
  });
});

test("lease updates preserve predicates and roll back",async()=>{
  const {PGlite}=await import("@electric-sql/pglite");
  const {withObserverStorage}=await import("../scripts/staging/observer-storage.mjs");
  const {companionDb}=await import("../lib/companion-storage.ts");
  const db=new PGlite();
  try {
    await db.exec("create table erika_social_turns(id text, status text, reply_working_at timestamptz); insert into erika_social_turns values ('fixture','pending',null)");
    await db.exec("begin");
    await withObserverStorage(db,async()=>{
      const patch={method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({reply_working_at:"2026-12-04T19:00:00Z"})};
      const path="erika_social_turns?id=eq.fixture&status=eq.pending&or=(reply_working_at.is.null,reply_working_at.lt.2026-12-04T18:00:00Z)";
      assert.equal((await companionDb(path,patch)).length,1);
      assert.deepEqual(await companionDb(path,patch),[]);
      assert.equal((await companionDb("erika_social_turns?id=eq.fixture&select=status&limit=1"))[0].status,"pending");
    });
    await db.exec("rollback");
    assert.equal((await db.query("select reply_working_at from erika_social_turns")).rows[0].reply_working_at,null);
  } finally {
    await db.close();
  }
});
