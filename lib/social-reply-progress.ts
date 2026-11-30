import type {SocialTurn} from "./social-threads.ts";

export function socialReplyProgress(turn:SocialTurn, now:number) {
  if (turn.status!=="pending") return turn.status;
  const working=Date.parse(turn.reply_working_at ?? "");
  if (working<=now && now-working<65000) return "typing";
  return Date.parse(turn.reply_due_at ?? "")>now ? "scheduled" : "queued";
}
