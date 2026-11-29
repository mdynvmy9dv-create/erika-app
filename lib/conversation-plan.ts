import { validWorldEntry, type WorldEntry, type WorldPerson } from "./shared-world.ts";

export const planInstructions = `When an exchange contains a concrete invitation from you to Alex, you may include a plan object alongside the reply. Use title, detail, invitation (an exact quote from one of your messages in this conversation), acceptance (the full exact message from Alex explicitly agreeing, or null), and starts_at (ISO 8601 with offset or null). Resolve relative dates in Portland using the supplied current time. Leave the time null when there is ambiguity. Confirm only when Alex agreed and both sides agreed on timing. Keep the same invitation quote while discussing the same plan. Never infer Alex's agreement or mark attendance or completion.`;

export function conversationPlan(value:unknown, id:string, character:Exclude<WorldPerson,"alex">,
    alexMessages:string[], characterMessages:string[], now:Date): WorldEntry | undefined {
  if (!value || typeof value !== "object") return;
  const plan = value as Record<string,unknown>;
  if (typeof plan.invitation !== "string" || plan.invitation.trim().length < 8 ||
      !characterMessages.some(message => message.includes(plan.invitation as string)) ||
      typeof plan.title !== "string" || typeof plan.detail !== "string") return;
  const acceptance = plan.acceptance;
  const accepted = typeof acceptance === "string" && acceptance.trim().length >= 2 &&
    alexMessages.some(message => message.trim()===acceptance.trim()) &&
    /\b(?:yes|yeah|yep|sure|okay|ok|let['’]s|sounds good|i['’]m in|i can|works for me)\b/i.test(acceptance) &&
    !/\b(?:no|not|can['’]t|cannot|maybe)\b/i.test(acceptance);
  const start = typeof plan.starts_at === "string" ? Date.parse(plan.starts_at) : NaN;
  if (Number.isFinite(start) && start < now.getTime() - 3600000) return;
  const entry: WorldEntry = {
    id, revision:0, kind:"event", title:plan.title.trim().slice(0,140), detail:plan.detail.trim().slice(0,1200),
    state:accepted && Number.isFinite(start) ? "confirmed" : "proposed",
    starts_at:Number.isFinite(start) ? plan.starts_at as string : null, ends_at:null,
    audience:["alex",character], participants:["alex",character], organizer:character,
    rsvps:{[character]:"accepted", ...(accepted ? {alex:"accepted"} : {})},
    source:"Direct conversation",
  };
  return validWorldEntry(entry) ? entry : undefined;
}
