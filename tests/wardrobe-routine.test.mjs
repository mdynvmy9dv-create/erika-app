import {test} from "node:test";
import assert from "node:assert/strict";
import {advanceWardrobe} from "../lib/wardrobe-store.ts";

test("two Portland days preserve outfits between changes and record distinct activity transitions", async t => {
  process.env.SUPABASE_URL = "https://wardrobe.test";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture";
  const history = [];
  const row = {revision:0,current_outfit:null,catalog:{outfits:[], preferences:[], items:
    ["lounge","work","gym","evening","casual"].map(occasion=>({
      id:occasion, name:occasion, slot:"dress", approved:true, occasions:[occasion], weather:["cool"],
    }))}};
  t.mock.method(globalThis,"fetch",async (input, init) => {
    if (String(input).includes("api.weather.gov/points")) return Response.json({properties:{forecastHourly:"https://api.weather.gov/gridpoints/PQR/1,2/forecast/hourly"}});
    if (String(input).includes("api.weather.gov/gridpoints")) return Response.json({properties:{periods:[
      {startTime:"2026-11-27T00:00:00Z",endTime:"2026-11-30T00:00:00Z",temperature:50,temperatureUnit:"F"}
    ]}});
    if (String(input).includes("/erika_room_sessions")) return Response.json([]);
    if (init.method === "PATCH") {
      const next = JSON.parse(init.body);
      Object.assign(row,next);
      if (next.current_outfit) history.push(next.current_outfit);
    }
    return Response.json([row]);
  });
  for (const stamp of ["2026-11-27T15:00Z","2026-11-27T17:00Z","2026-11-27T17:20Z",
    "2026-11-27T23:00Z","2026-11-28T02:00Z","2026-11-28T06:00Z",
    "2026-11-28T17:00Z","2026-11-29T02:00Z"]) await advanceWardrobe(new Date(stamp));
  assert.deepEqual(history.map(entry=>entry.occasion),["lounge","work","gym","evening","casual","evening"]);
  assert.deepEqual(history.map(entry=>entry.changes),[1,2,3,4,1,2]);
  assert.equal(history[2].reason,"Scheduled gym session");
});
