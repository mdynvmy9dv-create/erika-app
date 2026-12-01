import {companionDb} from "./companion-storage.ts";
import type {SocialThread,SocialTurn} from "./social-threads.ts";

export async function requeueUnstartedSocialReply(thread:SocialThread,id:string,now:Date,failure:"budget_or_duplicate"|"reply_failed"="budget_or_duplicate") {
  const reservations=await companionDb<unknown[]>(
    "erika_usage_reservations?or=(event_key.eq.social-thread:"+id+",event_key.like.social-thread:"+id+":*)&select=event_key&limit=1");
  if (reservations.length) return;
  const [updated]=await companionDb<SocialTurn[]>(
    "erika_social_turns?id=eq."+id+"&thread=eq."+thread+
    "&status=eq.failed&failure_code=eq."+failure+"&or=(initiated_by_character.is.false,initiated_by_character.is.null)",{
      method:"PATCH",headers:{Prefer:"return=representation"},
      body:JSON.stringify({status:"pending",reply_due_at:now.toISOString(),reply_working_at:null,failure_code:null}),
    });
  return updated;
}
