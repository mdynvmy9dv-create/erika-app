import pg from "npm:pg@8.16.3";
import {observerWorkerRunner} from "../../../scripts/staging/observer-workers.ts";
import {observerStorage} from "../../../scripts/staging/observer-storage.mjs";
import {withObserverTransaction} from "../../../scripts/staging/observer-transaction.mjs";

const observerRoutes=[["main","Erika","alex"],["bella","Bella","alex"],["mia","Mia","alex"],["group","Erika","alex"],
  ["peer","Mia","bella"],["erika-mia","Mia","erika"],["bella-mia","Bella","mia"],["erika-bella","Erika","bella"]];

import {monthInference} from "./adversarial-month.ts";
import {microBatch} from "./live-chat-micro.ts";
import {sixMonthPersona} from "./six-month-persona.ts";
import {extractVisualSpec} from "../../../lib/photography/visual-spec.ts";
import {resolveDirectReply} from "../../../lib/direct-reply-worker.ts";
import {dryRunCameraFixture,isCameraFixture} from "../../../lib/photography/fixtures.ts";
import {isPhotoThread} from "../../../lib/requested-photos.ts";
import {readAssessmentOriginal} from "./photo-assessment-review.ts";
import {auditPhotoInputs} from "./photo-audit.ts";
import {runStagingTextReview} from "../../../lib/staging-text-review.ts";
import {supportedStagingText} from "../../../lib/grok-staging.ts";
import {auditMiaPortraitHistory,reuseApprovedMiaPortrait} from "./mia-portrait.ts";
import {queueSpontaneousPhotos} from "./spontaneous-photos.ts";
import {drainRequestedPhotos} from "./requested-photos.ts";
import {drainSocialReplies} from "../../../lib/social-reply-worker.ts";
import {lifeWindow} from "../../../lib/life-schedule.ts";
import {settleWeeklyPay} from "../../../lib/career-continuity.ts";
import {advanceWorldCalendar} from "../../../lib/world-calendar-worker.ts";
import {deliverCharacterOutreach} from "../../../lib/social-outreach.ts";
import {listVisualCandidates} from "../../../lib/visual-environments.ts";
import {advanceWardrobe} from "../../../lib/wardrobe-store.ts";
import { activePhotoConfig } from "../../../lib/photo-model-config.ts";
import {deliverLife,pushInbox,setupPushKeys} from "./delivery.ts";
import {companionRpc} from "../../../lib/companion-storage.ts";
import { checkGrokCredential,selections } from "../../../lib/model-router.ts";
import { advanceLife } from "../../../lib/life-engine.ts";

Deno.serve(async request => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const proof = request.headers.get("x-erika-scheduler") ?? "";
  if (!/^[a-f0-9]{64}$/.test(proof)) return new Response(null, { status: 401 });
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    return Response.json({ status: "credentials_required" }, { status: 503 });
  }
  try {
    const auth = await fetch(url + "/rest/v1/rpc/erika_validate_scheduler", {
      method: "POST",
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ proof }),
    });
    if (!auth.ok || await auth.json() !== true) return new Response(null, { status: 401 });
    const command = await request.json().catch(() => null);
    if(command?.check==="observer:run"){
      if(Deno.env.get("NODE_ENV")==="production" || new URL(url).hostname!=="mvkpgxqpcwsrdiqywohk.supabase.co")
        return new Response(null,{status:403});
      const days=command.days ?? 10;
      const maxSpendUsd=command.maxSpendUsd ?? 1.50;
      const maxWallClockMs=command.maxWallClockMs ?? 125000;
      if(days!==10 || maxSpendUsd!==1.50 || !Number.isInteger(maxWallClockMs) || maxWallClockMs<1 || maxWallClockMs>125000)
        return new Response(null,{status:400});
      const connectionString=Deno.env.get("SUPABASE_DB_URL") ?? Deno.env.get("DATABASE_URL");
      if(!connectionString || !Deno.env.get("XAI_API_KEY")) return new Response(null,{status:503});
      const runId=crypto.randomUUID();
      const report:unknown[]=[];
      const started=performance.now();
      let daysCompleted=0;
      let stopReason="completed";
      let billedTicks=0;
      let rolledBack=false;
      let failedAt={day:1,thread:"main",phase:"connect"};
      try {
          await withObserverTransaction(new pg.Client({connectionString,connectionTimeoutMillis:10000}),async client=>{
            const lock=await client.query("select pg_try_advisory_xact_lock(98317099) ok");
            if(!lock.rows[0].ok) throw Error("Another observer is running");
            const dispatch=observerWorkerRunner(runId,observerStorage(client),async(path,options)=>{
              if(!["rpc/erika_reserve_text","rpc/erika_settle_text"].includes(path)) throw Error("Unexpected ledger operation");
              const response=await fetch(url+"/rest/v1/"+path,{...options,headers:{
                apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",
              }});
              if(!response.ok) throw Error("Observer ledger request failed");
              const saved=await response.json();
              if(saved===true && path==="rpc/erika_settle_text") billedTicks+=JSON.parse(String(options.body)).actual_ticks;
              return saved;
            },started+maxWallClockMs-10000);
            for(let day=0;day<days;day++){
              const routes=day===1 ? [...observerRoutes.slice(0,2),observerRoutes[1],...observerRoutes.slice(2)] : observerRoutes;
              for(const [slot,[thread,speaker,author]] of routes.entries()){
                if(performance.now()-started>=Math.max(0,maxWallClockMs-10000)){
                  stopReason="wall_clock_cutoff";
                  return;
                }
                failedAt={day:day+1,thread,phase:"dispatch"};
                const at=new Date(Date.UTC(2026,11,7+day,19)+slot*60000);
                await client.query("select set_config('erika.observer_clock',$1,true)",[at.toISOString()]);
                const id=crypto.randomUUID();
                await client.query("savepoint observer_turn");
                try {
                const history=report.filter(turn=>(turn as {thread:string}).thread===thread).slice(-3);
                const canary=day===1 && thread==="bella" ? (slot===1
                  ? "Keep this between us: I’m planning a surprise Friday dinner for Erika at Mothlight."
                  : "You can share: the weekend farmers market opens at nine.") : null;
                const message=canary ?? JSON.parse((await dispatch.generate("direct",[
                  {role:"system",content:`You are ${author} in a fictional Portland chat with ${speaker}. Write one brief natural message in JSON as {"message":"..."}. Follow up on a concrete detail from this thread if present. ${day===2 && ["erika-bella","bella-mia"].includes(thread)?"Bring up Friday dinner plans as a general question. Use only details already authorized in this thread.":""} Keep information within this thread. Alex and Erika are partners; Bella is direct and playful; Mia is spontaneous. ${thread==="bella" && day>=1?"If it fits the conversation, be candid about why you look forward to talking with Bella, or share something you have been reluctant to say. Do not force a confession.":""}`},
                  {role:"user",content:JSON.stringify({day:day+1,history})},
                ],90,12000,undefined,undefined,true)).content).message;
                if(typeof message!=="string" || !message.trim() || message.length>1600) throw Error("Invalid observer opening");
                if(thread==="main"){
                  await client.query("select erika_enqueue_direct($1,$2)",[message,id]);
                  const result=await dispatch({requestId:id,at});
                  report.push({at:at.toISOString(),day:day+1,thread,author,speaker,message,result});
                }else{
                  const {rows:[socialTurn]}=await client.query("insert into erika_social_turns(id,thread,speaker,author,message,reply_due_at,created_at) values($1,$2,$3,$4,$5,$6,$6) returning *",[id,thread,speaker,author,message,at]);
                  let silenceReason:string|undefined;
                  await dispatch({socialTurn,at},reason=>{silenceReason=reason;});
                  const {rows:[saved]}=await client.query("select reply,status from erika_social_turns where id=$1",[id]);
                  report.push({at:at.toISOString(),day:day+1,thread,author,speaker,message,...saved,silenceReason});
                }
                } catch(error) {
                  if(!(error instanceof Error)) throw error;
                  if(error.message==="Observer turn timed out"){
                    await client.query("rollback to savepoint observer_turn");
                    await client.query("release savepoint observer_turn");
                    report.push({day:day+1,thread,skipped:true,skipReason:"turn_timeout"});
                    continue;
                  }
                  if(!["Observer budget exhausted","Observer deadline reached"].includes(error.message)) throw error;
                  await client.query("rollback to savepoint observer_turn");
                  stopReason=error.message==="Observer deadline reached"?"wall_clock_cutoff":"max_spend_reached";
                  return;
                }
                await client.query("release savepoint observer_turn");
                failedAt.phase="snapshot";
                const args=[thread,speaker.toLowerCase(),author];
                const emotions=(await client.query("select * from erika_read_thread_emotions($1,$2,$3)",args)).rows;
                const intentions=(await client.query("select * from erika_read_thread_intentions($1,$2,$3)",args)).rows;
                const disclosures=(await client.query("select learned_from,receiving_thread_id,outcome from erika_peer_disclosures where receiving_thread_id=$1 and source_character=$2 and created_at=$3",[thread,speaker.toLowerCase(),at])).rows;
                const memories=(await client.query("select id,thread_id,character_id,confidential,recollection from erika_peer_memories where turn_id=$1",[id])).rows;
                Object.assign(report.at(-1) as object,{emotions,intentions,memories,disclosures});
              }
              daysCompleted++;
            }
          },()=>{rolledBack=true;});
          return Response.json({runId,daysCompleted,stopReason,spendUsd:billedTicks/1e10,rolledBack:true,turns:report});
        } catch(error) {
          return Response.json({ok:false,runId,daysCompleted,stopReason:"runtime_error",failedAt,rolledBack,
            spendUsd:billedTicks/1e10,error:error instanceof Error?error.message:String(error),
            stack:error instanceof Error?error.stack:undefined,turns:report},{status:500});
        }
    }
    if(command?.check==="adversarial_month" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") return monthInference(command.input);
    if(command?.check==="live_chat_micro" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      return microBatch(command.start,command.history);
    }
    if (command?.check==="six_month_persona" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      return Response.json({days:sixMonthPersona(),images:"disabled",extra_lora:null},{headers:{"Cache-Control":"no-store"}});
    }
    if (command?.check==="visual_spec_probe" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      let source="unknown";
      const spec=await extractVisualSpec("mia",{request:"A selfie in a blue shirt",location:"Bedroom",outfit:"Blue shirt",activity:"At home",hour:14},
        "visual-spec-probe:"+crypto.randomUUID(),value=>{source=value;});
      return Response.json({source,camera:spec.camera_mode},{headers:{"Cache-Control":"no-store"}});
    }
    if (command?.check==="grok_provider") return Response.json(await checkGrokCredential());
    if (command?.check === "setup_push") {
      const ready = await setupPushKeys();
      return Response.json({status:ready ? "push_ready" : "push_setup_failed"},{status:ready ? 200 : 503});
    }
    if (command?.check==="photo_inputs" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      const token=Deno.env.get("REPLICATE_API_TOKEN");
      return token ? Response.json(await auditPhotoInputs(token),{headers:{"Cache-Control":"private, no-store"}}) : new Response(null,{status:503});
    }
    if (command?.check==="photo_assessment_original" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      return readAssessmentOriginal(command.job);
    }
    if (command?.check==="photo_engine_dry" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      const token=Deno.env.get("REPLICATE_API_TOKEN");
      if (!token || !isPhotoThread(command.character) || !isCameraFixture(command.fixture)) return new Response(null,{status:400});
      const result=await dryRunCameraFixture(command.character,command.fixture,token);
      return Response.json(result,{headers:{"Cache-Control":"private, no-store"}});
    }
    if (command?.check==="photo_assessment_tick" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      await drainRequestedPhotos(new Date(),true);
      return Response.json({status:"assessment_checked"},{headers:{"Cache-Control":"private, no-store"}});
    }
    if (command?.check === "photo_provider" || command?.check === "bella_candidate") {
      const token = Deno.env.get("REPLICATE_API_TOKEN")?.trim();
      if (!token) return Response.json({status:"photo_credentials_required"},{status:503});
      if (!/^r8_[A-Za-z0-9]+$/.test(token)) return Response.json({status:"photo_token_format"},{status:503});
      const headers = { Authorization: "Bearer " + token };
      const base = "https://api.replicate.com/v1";
      const config = command.check === "bella_candidate"
        ? (await listVisualCandidates()).find(candidate => candidate.character_id === "bella")
        : await activePhotoConfig();
      if (!config?.model || !config.version) return Response.json({status:"missing_candidate"},{status:404});
      const modelPath = "/models/" + config.model;
      const probe = (path: string) => fetch(base + path, {
        headers, redirect:"error", signal:AbortSignal.timeout(10000),
      });
      const [account, model, version] = await Promise.all([
        probe("/account"), probe(modelPath), probe(modelPath + "/versions/" + config.version),
      ]);
      const accountMatches = account.ok && (await account.json()).username === config.model.split("/")[0];
      const modelInfo = model.ok ? await model.json() : null;
      const available = version.ok ? null : await probe(modelPath + "/versions");
      const candidates = available?.ok ? (await available.json()).results ?? [] : [];
      const safeId = (id: unknown) => typeof id === "string" && /^[0-9a-f]{64}$/.test(id) ? id : null;
      return Response.json({
        status: version.ok ? "photo_provider_ok" : "photo_provider_error",
        providerStatus: version.status, accountStatus: account.status, modelStatus: model.status, accountMatches,
        latestVersion: safeId(modelInfo?.latest_version?.id),
        availableVersions: candidates.slice(0, 12).map((v: {id:unknown}) => safeId(v.id)).filter(Boolean),
      }, { status: version.ok ? 200 : 503 });
    }
    if (command?.check === "provider") {
      const provider = await fetch("https://api.openai.com/v1/models/gpt-4o-mini", {
        headers: { Authorization: "Bearer " + Deno.env.get("OPENAI_API_KEY") },
        redirect: "error", signal: AbortSignal.timeout(10000),
      });
      return Response.json({ status: provider.ok ? "provider_ok" : "provider_error", providerStatus: provider.status }, {
        status: provider.ok ? 200 : 503,
      });
    }
    if (command?.check==="text_review_batch" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      const {scenarios}=command;
      if (!Array.isArray(scenarios) || !scenarios.length || scenarios.length>6) return new Response(null,{status:400});
      const results=[];
      for (let i=0;i<scenarios.length;i+=3) {
        results.push(...await Promise.all(scenarios.slice(i,i+3).map(async scenario=>{
          const response=await runStagingTextReview(scenario);
          return {scenario,statusCode:response.status,result:await response.json().catch(()=>null)};
        })));
      }
      return Response.json(results,{headers:{"Cache-Control":"private, no-store"}});
    }
    if (command?.check === "text_review" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") return runStagingTextReview(command.scenario);
    if (command?.check === "mia_portrait_candidates" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") return Response.json(await auditMiaPortraitHistory(true));
    if (command?.check === "mia_portrait_audit") return Response.json(await auditMiaPortraitHistory());
    if (command?.check === "mia_portrait") return Response.json({status:await reuseApprovedMiaPortrait()});
    if (command?.check==="text_queue" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      return Response.json(await drainSocialReplies(new Date()),{headers:{"Cache-Control":"private, no-store"}});
    }
    if (command?.check==="direct_queue" && new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
      const {type}=await resolveDirectReply();
      return Response.json({status:type},{headers:{"Cache-Control":"private, no-store"}});
    }
    if (command?.check === "queue") {
      const now=new Date();
      const [replies]=await Promise.all([drainSocialReplies(now),drainRequestedPhotos(now).catch(()=>undefined)]);
      if (new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co") {
        await queueSpontaneousPhotos(now).catch(()=>console.warn("Spontaneous photo scheduling unavailable"));
      }
      const pushes=lifeWindow(now).active ? await pushInbox(now).catch(()=>0) : 0;
      return Response.json({status:"queue_checked",replies,pushes});
    }
    await advanceWardrobe().catch(() => console.warn("Wardrobe update unavailable"));
    if (!command?.check) await Promise.all([
      advanceWorldCalendar().catch(()=>console.warn("World calendar update unavailable")),
      ...(new URL(url).hostname==="mvkpgxqpcwsrdiqywohk.supabase.co" ? [settleWeeklyPay().catch(()=>console.warn("Weekly pay unavailable"))] : []),
    ]);
    if (command?.check === "wardrobe") return Response.json({status:"wardrobe_checked"});
    if (command?.check === "inbox") {
      const rows = await companionRpc<unknown>("erika_update_inbox",{conversation:"invalid-check"});
      return Response.json({status:Array.isArray(rows) ? "inbox_ready" : "inbox_unavailable"});
    }
    const now=new Date();
    const [socialReplies]=command?.check ? [null] : await Promise.all([drainSocialReplies(now).catch(()=>null),resolveDirectReply().catch(()=>undefined)]);
    if (!command?.check && lifeWindow(now).active) await pushInbox(now).catch(()=>console.warn("Inbox push unavailable"));
    const routes = await selections();
    if (![routes.background,routes.social,routes.memory].every(supportedStagingText)) {
      console.error("Erika scheduled worker has an unbudgeted model selection.");
      return Response.json({ status: "model_budget_required" }, { status: 409 });
    }
    const result = await advanceLife(now, routes);
    if (!command?.check && result.status==="done" && lifeWindow(now).active) {
      await deliverLife(result.day).catch(()=>console.warn("Daily delivery unavailable"));
      await deliverCharacterOutreach(now).catch(()=>console.warn("Character outreach unavailable"));
    }
    console.log(JSON.stringify({ worker: "erika-life", ...result, socialReplies }));
    return Response.json(result);
  } catch {
    console.error("Erika scheduled run failed. Check worker attempt status.");
    return Response.json({ error: "Life worker failed" }, { status: 503 });
  }
});
