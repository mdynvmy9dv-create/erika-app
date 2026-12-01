import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

export default async function nextConfig(phase:string):Promise<NextConfig> {
  if (phase===PHASE_PRODUCTION_BUILD && process.env.VERCEL_ENV==="preview" && process.env.VERCEL_GIT_COMMIT_REF==="dev/erika-2") {
    const key=process.env.XAI_API_KEY;
    if (!key) {
      console.log("Staging Grok model probe: key missing");
    } else {
      try {
        const result=await fetch("https://api.x.ai/v1/models/grok-4.3",{
          headers:{Authorization:"Bearer "+key},redirect:"error",signal:AbortSignal.timeout(6500),
        });
        console.log("Staging Grok model probe: HTTP "+result.status);
      } catch {
        console.log("Staging Grok model probe: connection unavailable");
      }
    }
  }
  return {devIndicators:false};
}
