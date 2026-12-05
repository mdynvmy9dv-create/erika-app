import {withCompanionStorage,type CompanionStorage} from "../../lib/companion-storage.ts";
import {resolveDirectReply} from "../../lib/direct-reply-worker.ts";
import {resolveSocialReply} from "../../lib/social-reply-worker.ts";
import type {SocialTurn} from "../../lib/social-threads.ts";
import {observerInference} from "./observer-inference.ts";

type Window = {at:Date; requestId:string; socialTurn?:never} | {at:Date; socialTurn:SocialTurn; requestId?:never};

export function observerWorkerRunner(runId:string, story:CompanionStorage, ledger:CompanionStorage, deadline=Infinity) {
  if(story===ledger) throw Error("Observer story and ledger require separate connections");
  const infer=observerInference(runId,ledger,undefined,deadline);
  let inferenceError:unknown;
  const generate:typeof infer=(...args)=>infer(...args).catch(error=>{
    inferenceError=error;
    throw error;
  });
  let failed=false;
  const dispatch=async(window:Window,onSilence?:Parameters<typeof resolveSocialReply>[3])=>{
    if(failed) throw Error("Observer run halted");
    inferenceError=undefined;
    try {
      return await withCompanionStorage(story,async()=>{
        if(window.socialTurn){
          if(!await resolveSocialReply(window.socialTurn,window.at,generate,onSilence)) throw Error("Observer social turn did not commit");
          return;
        }
        const result=await resolveDirectReply(window.requestId,window.at,generate);
        if(result.type!=="text" && result.type!=="silent") throw Error("Observer direct turn did not commit");
        return result;
      });
    } catch(error) {
      failed=(inferenceError instanceof Error ? inferenceError.message : "")!=="Observer turn timed out";
      throw inferenceError ?? error;
    }
  };
  return Object.assign(dispatch,{generate});
}
