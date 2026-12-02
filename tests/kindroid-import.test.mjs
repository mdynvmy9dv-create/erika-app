import * as imageProvider from "../supabase/functions/erika-life/image-provider.ts";
import * as phonePhotography from "../lib/phone-photography.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {parseKindroidImport} from "../lib/kindroid-import.ts";
import {validPushEndpoint} from "../lib/push-endpoint.ts";

test("updated exports retain original text and stable deduplication keys",()=>{
 const message={role:"assistant",text:"  See you soon.  ",timestamp:"2026-11-28T21:00:00-08:00"};
 const original=parseKindroidImport({messages:[message],memories:["We like coffee"]});
 const updated=parseKindroidImport({messages:[message,{...message,timestamp:"2026-11-29T05:00:00Z"},{
   role:"user",text:"Okay",timestamp:"2026-11-29T05:01:00Z",
 }],memories:["We like coffee"," we   LIKE coffee "]});
 assert.equal(original.messages[0].text,message.text);
 assert.equal(updated.messages.length,2);
 assert.equal(original.messages[0].key,updated.messages[0].key);
 assert.equal(updated.memories.length,1);
 assert.equal(updated.memories[0].fingerprint,original.memories[0].fingerprint);
 assert.throws(()=>parseKindroidImport({messages:[{...message,timestamp:"2026-11-28"}]}),/timestamp/);
});
test("push destinations accept provider HTTPS hosts and reject arbitrary origins",()=>{
 assert.equal(validPushEndpoint("https://web.push.apple.com/token"),true);
 assert.equal(validPushEndpoint("https://fcm.googleapis.com/fcm/send/demo"),true);
 assert.equal(validPushEndpoint("https://fcm.googleapis.com.attacker.invalid/demo"),false);
 assert.equal(validPushEndpoint("https://user@web.push.apple.com/demo"),false);
 assert.equal(validPushEndpoint("https://127.0.0.1/service"),false);
});

test("proactive delivery retries without duplicate texts or photo predictions", async t => {
 const {readFile}=await import("node:fs/promises");
 const ts=(await import("typescript")).default;
 const code=ts.transpileModule(await readFile(new URL("../supabase/functions/erika-life/delivery.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const day="2026-12-01";
 const state={settled:false,push_claimed:false,photo_status:"none",prediction_id:null};
 const messages=new Map(), reservations=new Set();
 let starts=0;
 const storage={
   async companionDb(path,options={}) {
     if(path.startsWith("erika_delivery_settings"))return [{proactive:true,photos:true,photo_reservation_cents:25}];
     if(path.startsWith("erika_life_events"))return [{content:{outreach:"Want to grab coffee later?",photoMoment:"Holding a coffee in daylight"}}];
     if(path.startsWith("erika_push_devices"))return [];
     if(options.method==="POST")return;
     if(options.method==="PATCH"){
       const [field,filter]=[...new URLSearchParams(path.split("?")[1])].at(-1);
       if(String(state[field])!==filter.slice(3))return [];
       Object.assign(state,JSON.parse(options.body));
       return [{...state}];
     }
     return [{...state}];
   },
   async companionRpc(name,args) {
     if(name==="erika_delivery_secrets")return {};
     if(name==="erika_reserve_budget"){if(reservations.has(args.event_id))return false;reservations.add(args.event_id);return true;}
     if(name==="erika_append_message"){if(messages.has(args.import_key))return false;messages.set(args.import_key,args);return true;}
     throw Error(name);
   },
 };
 t.mock.method(globalThis,"fetch",async (url,options)=>{
   const path=String(url);
   if(path==="https://api.replicate.com/v1/predictions"&&options.method==="POST"){starts++;assert.match(JSON.parse(options.body).input.prompt, /White tee/);return Response.json({id:"fixture"});}
   if(path.endsWith("/predictions/fixture"))return Response.json({status:"succeeded",output:["https://replicate.delivery/synthetic.png"]});
   if(path.endsWith("/synthetic.png"))return new Response(new Uint8Array([137,80,78,71]),{headers:{"content-type":"image/png"}});
   if(path.includes("/storage/v1/object/"))return new Response(null,{status:201});
   throw Error(path);
 });
 const exports={};
 new Function("require","exports","Deno",code)(name=>{
   if(name.includes("image-provider"))return imageProvider;
   if(name.includes("companion-storage"))return storage;
   if(name.includes("photo-download"))return {downloadPhoto:async()=>({bytes:new Uint8Array([137,80,78,71]),contentType:"image/png",extension:"png"})};
   if(name.includes("character-scene"))return {readErikaScene:async()=>({outfit:{occasion:"casual",description:"White tee"},environment:null})};
   if(name.includes("phone-photography"))return phonePhotography;
   if(name.includes("photo-planning"))return {planPhonePhoto:async (character,moment)=>phonePhotography.resolvePhotoPlan(character,moment)};
   if(name.includes("photo-style-store"))return {activePhotoStyle:async()=>"everyday-v2"};
   if(name.includes("photo-model-config"))return {activePhotoConfig:async()=>({})};
   if(name.includes("erika-photo"))return {erikaPhotoPrediction:prompt=>({input:{prompt}})};
   if(name.includes("push-endpoint"))return {validPushEndpoint};
   return {};
 },exports,{env:{get:name=>({SUPABASE_URL:"https://test.invalid",REPLICATE_API_TOKEN:"fixture",SUPABASE_SERVICE_ROLE_KEY:"fixture"})[name]}});
 await exports.deliverLife(day);
 assert.equal(state.photo_status,"pending");
 await exports.deliverLife(day);
 await exports.deliverLife(day);
 assert.equal(starts,1);
 assert.equal(reservations.size,1);
 assert.equal(messages.size,2);
 assert.equal(state.settled,true);
 assert.equal(messages.get("life:"+day+":photo").media,"/api/photos/erika-life-"+day+".png");
});

test("source records preserve exact text and dates with repeatable fingerprints", () => {
  const [first, second] = ["2026-11-28T19:00:00-08:00", "2026-11-29T03:00:00Z"];
  const records = parseKindroidImport({ records: [
    { kind: "journal", text: "  Original entry.\nSecond line.", timestamp: first },
    { kind: "journal", text: "Original entry. Second line.", timestamp: second },
    { kind: "backstory", text: "No original date." },
    { kind: "directive", text: "Stored for review." },
  ] }).records;
  assert.equal(records.length, 3);
  assert.equal(records[0].body, "  Original entry.\nSecond line.");
  assert.equal(records[0].original_timestamp, first);
  assert.equal(records[0].occurred_at, "2026-11-29T03:00:00.000Z");
  assert.equal(records[1].occurred_at, null);
  assert.throws(() => parseKindroidImport({ records: [{ kind: "directive", text: "A", timestamp: "2026-11-29" }] }));
});
