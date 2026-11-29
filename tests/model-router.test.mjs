import {test} from "node:test";
import assert from "node:assert/strict";
import {generateText, saveSelection, providerOptions} from "../lib/model-router.ts";

test("each task routes independently and switching keeps the same context", async t=>{
  const env={SUPABASE_URL:"https://db.example",SUPABASE_SERVICE_ROLE_KEY:"fixture",XAI_API_KEY:"x",OPENAI_API_KEY:"o",SELF_HOSTED_LLM_BASE_URL:"https://local.example/v1",HOSTED_LLM_BASE_URL:"https://hosted.example/v1"};
  const previous={...process.env};
  Object.assign(process.env,env);
  t.after(()=>{for(const key of Object.keys(env)){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}});
  const rows=new Map();
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(url.startsWith(env.SUPABASE_URL)){
      if(options.method==="POST"){const row=JSON.parse(options.body);rows.set(row.task,row);return new Response(null,{status:201});}
      return Response.json([...rows.values()]);
    }
    calls.push([url,JSON.parse(options.body)]);
    return Response.json({choices:[{message:{content:"ok"}}]});
  });
  const history=[{role:"system",content:"Character and recalled events"},{role:"user",content:"Remember our plans?"}];
  for(const [task,provider] of [["direct","xai"],["background","self_hosted"],["social","hosted"],["memory","openai"]]){
    await saveSelection(task,{provider,model:task+"-model"});
    assert.equal(await generateText(task,history),"ok");
    assert.equal(calls.at(-1)[1].model,task+"-model");
  }
  assert.deepEqual(calls.map(call=>new URL(call[0]).hostname),["api.x.ai","local.example","hosted.example","api.openai.com"]);
  await saveSelection("direct",{provider:"self_hosted",model:"alternate"});
  await generateText("direct",history);
  assert.deepEqual(calls.at(-1)[1].messages,calls[0][1].messages);
  assert.equal(rows.get("memory").model,"memory-model");
  assert.ok(providerOptions().every(p=>Object.keys(p).length===2));
});
