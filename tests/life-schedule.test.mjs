import assert from "node:assert/strict";
import {test} from "node:test";
import { lifeWindow } from "../lib/life-schedule.ts";

test("Portland quiet hours and day boundaries follow daylight saving time", () => {
  assert.deepEqual(lifeWindow(new Date("2026-11-29T03:59:00Z")), {day:"2026-11-28",active:true});
  assert.deepEqual(lifeWindow(new Date("2026-11-29T04:00:00Z")), {day:"2026-11-28",active:false});
  assert.deepEqual(lifeWindow(new Date("2026-11-29T08:00:00Z")), {day:"2026-11-29",active:false});
  assert.equal(lifeWindow(new Date("2026-07-15T15:59:00Z")).active,false);
  assert.equal(lifeWindow(new Date("2026-07-15T16:00:00Z")).active,true);
  assert.equal(lifeWindow(new Date("2026-11-29T17:00:00Z")).active,true);
});

test("three simulated days carry context forward and replays spend no calls", async t => {
  const {advanceLife, erikaLifeContext} = await import("../lib/life-engine.ts");
  const env = {SUPABASE_URL:"https://test.invalid", SUPABASE_SECRET_KEY:"sb_secret_fixture", OPENAI_API_KEY:"fixture"};
  const before = {...process.env};
  Object.assign(process.env, env);
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  });
  const events = new Map();
  const inputs = [];
  const tasks = ["background", "social", "memory"];
  t.mock.method(globalThis, "fetch", async (input, init = {}) => {
    const url = new URL(input);
    const data = init.body ? JSON.parse(init.body) : {};
    if (url.hostname === "api.openai.com") {
      const context = JSON.parse(data.messages[1].content);
      inputs.push(context);
      assert.equal(data.max_completion_tokens,500);
      const event = [
        {activity:"Yoga",mood:"calm",energy:"high",nextPlan:"Invite Bella"},
        {topic:"Yoga",turns:[{speaker:"Erika",text:"Want to join?"},{speaker:"Bella",text:"Yes."},{speaker:"Mia",text:"I’m in."}],outcome:"Yoga with Bella"},
        {fact:"Bella enjoys yoga with Erika",participants:["Bella"],preference:{subject:"partner yoga",tendency:"curious",evidence:"Erika invited Bella to try yoga together."}},
      ][(inputs.length-1)%3];
      return Response.json({choices:[{message:{content:JSON.stringify(event)}}]});
    }
    if (url.pathname.endsWith("/erika_conversation_revisions")) return Response.json([{version:9}]);
    if (url.pathname.endsWith("/erika_finish_life_revision")) {
      assert.equal(data.expected,9);
      assert.ok(data.recollections.every(memory=>memory.source_type==="social"));
      if (data.event_task==="background") {
        assert.equal(data.plans.length,3);
        assert.ok(data.plans.every(plan=>plan.state==="proposed" && !plan.participants.includes("alex")));
      }
      const row=events.get(data.event_day+data.event_task);
      assert.equal(row.created_at,data.owned_at);
      Object.assign(row,{status:"done",content:data.body});
      return Response.json(true);
    }
    if (url.pathname.endsWith("/erika_model_routes")) return Response.json(tasks.map(task=>({task,provider:"openai",model:"gpt-4o-mini"})));
    if (url.pathname.endsWith("/erika_profile")) return Response.json([]);
    if (url.pathname.endsWith("/erika_imported_memories")) return Response.json([{memory:"Erika and Alex enjoy low-key weekends."}]);
    if (url.pathname.endsWith("/erika_world_append")) return Response.json([]);
    if (url.pathname.endsWith("/erika_world_current")) return Response.json([]);
    if (url.pathname.endsWith("/erika_visual_environments")) return new Response(null,{status:204});
    if (url.pathname.endsWith("/erika_character_memories")) {
      if (init.method==="POST") {
        assert.ok(data.every(memory=>memory.source_type!=="experience"));
        return new Response(null,{status:204});
      }
      return Response.json([]);
    }
    if (url.pathname.endsWith("/messages")) return Response.json([]);
    const day = url.searchParams.get("day")?.slice(3);
    const task = url.searchParams.get("task");
    if (init.method === "POST") {
      const id = data.day+data.task;
      if (events.has(id)) return Response.json([]);
      const row = {...data,status:"running",attempts:1,created_at:new Date().toISOString()};
      events.set(id,row);
      return Response.json([row]);
    }
    if (init.method === "PATCH") {
      const row = events.get(day+task.slice(3));
      Object.assign(row,data);
      return Response.json([row]);
    }
    if (day) return Response.json([events.get(day+task.slice(3))]);
    return Response.json([...events.values()].reverse().filter(row=>row.status==="done" &&
      (task==="eq.memory" ? row.task==="memory" : row.task!=="memory")));
  });
  for (const date of ["2026-11-27","2026-11-28","2026-11-29"]) {
    const clock = new Date(date+"T18:00:00Z");
    assert.equal((await advanceLife(clock)).status,"done");
    assert.equal((await advanceLife(clock)).status,"done");
  }
  assert.equal(inputs.length,9);
  const friday = events.get("2026-11-27background");
  const sunday = events.get("2026-11-29background");
  assert.equal(friday.content.routines.Bella.activity, "Jewelry sales shift");
  assert.equal(friday.content.routines.Mia.activity, "College classes and study time");
  assert.equal(sunday.content.routines.Mia.busy, false);
  assert.equal(sunday.content.routines.Bella.busy, false);
  assert.equal(erikaLifeContext([friday])[0].content.routines, undefined);
  assert.ok(inputs.every(context => !JSON.stringify(context).includes("Heather-gray hoodie")));
  for (const index of [1,4,7]) {
    const context = inputs[index];
    assert.deepEqual(Object.keys(context), ["day", "characters", "sharedExchanges"]);
    assert.equal(context.characters.Bella.includes("jewelry sales"), true);
    assert.equal(JSON.stringify(context).includes("low-key weekends"), false);
    assert.equal(JSON.stringify(context).includes("partner yoga"), false);
    assert.equal(context.sharedExchanges.length, index === 1 ? 0 : index === 4 ? 1 : 2);
  }
  assert.ok(inputs.filter((_, index) => index % 3 !== 1).every(input => input.imported[0].memory.includes("low-key weekends")));
  for (const i of [3,6]) {
    const context=inputs[i];
    assert.equal(context.activities.at(-1).content.nextPlan,"Invite Bella");
    assert.equal(context.social.at(-1).content.outcome,"Yoga with Bella");
    assert.equal(context.memories.at(-1).content.fact,"Bella enjoys yoga with Erika");
    assert.equal(context.memories.at(-1).content.preference.subject,"partner yoga");
  }
  assert.equal((await advanceLife(new Date("2026-11-30T06:00:00Z"))).status,"quiet_hours");
  assert.equal(inputs.length,9);
});
