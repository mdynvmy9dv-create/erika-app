import {withCompanionStorage,type CompanionStorage} from "../../lib/companion-storage.ts";
import {grok43Reservation,stagingGrok} from "../../lib/grok-staging.ts";
import {generateTextWithUsage} from "../../lib/model-router.ts";

// The supplied ledger transport must use an independent, autocommit connection.
export function observerInference(runId:string, ledger:CompanionStorage, generate=generateTextWithUsage) {
  const cap=15_000_000_000;
  let held=0;
  let sequence=0;
  const dispatch:typeof generateTextWithUsage=async(task,messages,maxTokens=220,timeoutMs,_allowed,_eventId,json=false)=>{
    const estimate=grok43Reservation(typeof json==="object"?[...messages,{role:"system",content:JSON.stringify(json)}]:messages,maxTokens);
    if(held>=cap || estimate>cap-held) throw Error("Observer budget exhausted");
    held+=estimate;
    const eventId="observer:"+runId+":"+ ++sequence;
    const result=await withCompanionStorage(ledger,()=>generate(task,messages,maxTokens,timeoutMs,
      {provider:"xai",model:stagingGrok},eventId,json)).catch(error=>{
      held=cap;
      throw error;
    });
    const actual=result.usage.costTicks;
    if(actual===null || !Number.isSafeInteger(actual) || actual<0 || actual>estimate) {
      held=cap;
      throw Error("Observer usage missing or exceeds its reservation");
    }
    held+=actual-estimate;
    return result;
  };
  return dispatch;
}
