import assert from "node:assert/strict";
import {test} from "node:test";
import {observeInRollback} from "../scripts/staging/observer-transaction.mjs";

test("observer never dispatches when a reservation would exceed the run cap",async()=>{
  const events=[];
  const db={exec:async sql=>events.push(sql)};
  const report=await observeInRollback(db,[2,2,1],{
    maxTicks:3,
    reserve:window=>window,
    infer:async(window)=>{events.push("infer");return {reply:"hello",ticks:window};},
    recordUsage:async(_,ticks)=>events.push(ticks),
    commit:async()=> "committed",
  });
  assert.deepEqual(report,{turns:["committed"],spentTicks:2});
  assert.deepEqual(events,["begin","infer",2,"rollback"]);
});

test("observer rolls back if inference reports excess usage after the external accounting write",async()=>{
  const events=[];
  await assert.rejects(observeInRollback({exec:async sql=>events.push(sql)},[1],{
    maxTicks:1,reserve:()=>1,infer:async()=>({reply:"hello",ticks:2}),
    recordUsage:async(_,ticks)=>events.push(ticks),
    commit:async()=>assert.fail("overrun must never commit"),
  }),/exceeded its reservation/);
  assert.deepEqual(events,["begin",2,"rollback"]);
});

test("dedicated observer session rolls back and closes on failure",async()=>{
  const {withObserverTransaction}=await import("../scripts/staging/observer-transaction.mjs");
  const events=[];
  const client={
    connect:async()=>events.push("connect"),
    query:async sql=>events.push(sql),
    end:async()=>events.push("end"),
  };
  await assert.rejects(withObserverTransaction(client,async connection=>{
    assert.equal(connection,client);
    throw Error("Observer budget exhausted");
  }),/Observer budget exhausted/);
  assert.deepEqual(events,["connect","BEGIN",
    "SET LOCAL idle_in_transaction_session_timeout = '15min'",
    "SET LOCAL statement_timeout = '60s'","SET LOCAL lock_timeout = '10s'",
    "ROLLBACK","end"]);
});

test("observer retries timeouts with a fresh reservation and can continue after a skipped turn",async()=>{
  const {observerInference}=await import("../scripts/staging/observer-inference.ts");
  const attempts=[];
  const infer=observerInference("fixture",async()=>true,async(_task,_messages,_max,timeout,_selection,id)=>{
    attempts.push([id,timeout]);
    if(attempts.length<=2) throw new DOMException("Timed out","TimeoutError");
    return {usage:{costTicks:1}};
  },performance.now()+60000);
  await assert.rejects(infer("direct",[]),/Observer turn timed out/);
  await infer("direct",[]);
  assert.deepEqual(attempts.map(([id])=>id),["observer:fixture:1","observer:fixture:2","observer:fixture:3"]);
  assert.ok(attempts.every(([,timeout])=>timeout>0 && timeout<=45000));
});
