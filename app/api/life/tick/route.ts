import {companionRpc} from "@/lib/companion-storage";
import {scheduledTextReservation,supportedStagingText} from "@/lib/grok-staging";
import {checkGrokCredential,generateTextWithUsage,selections} from "@/lib/model-router";
import {textReviewPrompt} from "@/lib/staging-text-review";
import {displayableChatText} from "@/lib/chat-text";
import { createHash, timingSafeEqual } from "node:crypto";
import { advanceLife } from "@/lib/life-engine";
export const maxDuration = 240;
export async function GET(req:Request){
  const secret=process.env.CRON_SECRET;
  const digest=(s:string)=>createHash("sha256").update(s).digest();
  if(!secret || !timingSafeEqual(digest(req.headers.get("authorization")||""),digest("Bearer "+secret))) return new Response(null,{status:401});
  if(process.env.ERIKA_LIFE_ENABLED!=="true") return Response.json({status:"disabled"});
  try{return Response.json(await advanceLife());}catch{return Response.json({error:"Life worker failed"},{status:503});}
}


export async function POST(request:Request) {
  if (process.env.VERCEL_ENV!=="preview" || process.env.VERCEL_GIT_COMMIT_REF!=="dev/erika-2") {
    return new Response(null,{status:404});
  }
  const proof=request.headers.get("x-erika-scheduler") ?? "";
  if (!/^[a-f0-9]{64}$/.test(proof)) return new Response(null,{status:401});
  try {
    if (!await companionRpc<boolean>("erika_validate_scheduler",{proof})) return new Response(null,{status:401});
    const {check,scenario}=await request.json().catch(()=>({}));
    const headers={"Cache-Control":"private, no-store"};
    if (check==="grok_provider") return Response.json(await checkGrokCredential(),{headers});
    if (check!=="text_review") return new Response(null,{status:400});
    const turns=textReviewPrompt(scenario);
    if (!turns) return new Response(null,{status:400});
    const selected=(await selections()).direct;
    if (selected.provider!=="xai" || !supportedStagingText(selected)) return Response.json({status:"grok_not_active"},{status:409,headers});
    const reserved=await companionRpc<boolean>("erika_reserve_budget",{
      event_id:"grok-review-v1:"+scenario,amount:scheduledTextReservation(selected),
    });
    if (!reserved) return Response.json({status:"budget_or_existing_review"},{status:409,headers});
    const {content,...result}=await generateTextWithUsage("direct",turns,120,15000,selected);
    const parsed=JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi,""));
    if (!parsed || (parsed.message!==null && !displayableChatText(parsed.message))) return Response.json({status:"invalid_reply",...result},{status:502,headers});
    const reply=parsed.message===null ? null : displayableChatText(parsed.message);
    return Response.json({status:"reviewed",scenario,reply,words:reply?.split(/\s+/).length ?? 0,question:reply?.includes("?") ?? false,...result},{headers});
  } catch (error) {
    console.warn("Staging model review failed",error instanceof Error ? error.message : "unknown");
    return Response.json({status:"review_unavailable"},{status:503,headers:{"Cache-Control":"private, no-store"}});
  }
}
