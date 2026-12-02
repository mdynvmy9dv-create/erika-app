import {directGrounding} from "./direct-grounding.ts";
import {conversationEvaluation} from "./conversation-evaluation.ts";
import {supportedStagingText} from "./grok-staging.ts";
import {generateTextWithUsage,selections,TextBudgetUnavailable} from "./model-router.ts";
import {displayableChatText} from "./chat-text.ts";
import {chatCharacterStyle,textingStyle} from "./chat-style.ts";
import type {Turn} from "./model-router.ts";

export const textReviewCases = {
  "erika-affection": {character:"Erika", situation:"Alex is your partner. You live together and know each other well.", message:"Long day. Finally headed home, babe."},
  "erika-silence": {character:"Erika", situation:"Alex is your partner. You both said goodnight already.", message:"thanks babe ❤️"},
  "bella-opinion": {character:"Bella", situation:"Alex is Erika’s partner and knows you well. You prefer making your own plans.", message:"Let's hit the exact same place again Saturday."},
  "bella-plans": {character:"Bella", situation:"You have an early shift Saturday and want a later get-together instead.", message:"So coffee at 7 on Saturday?"},
  "mia-humor": {character:"Mia", situation:"Alex knows you well. You just got out of an exhausting class.", message:"How did your 8 a.m. class treat you?"},
  "mia-group": {character:"Mia", situation:"This is a group chat with Alex, Bella and Erika. Bella already said she can bring snacks.", message:"Anybody bringing anything besides snacks?"},
} as const;

export function textReviewPrompt(id:unknown):Turn[]|undefined {
  if (typeof id!=="string") return;
  const questions:Record<string,string>={
    "grounding-breakfast-v1":"What do I like with breakfast now?",
    "grounding-shift-v1":"Are you on shift already or starting later?",
    "grounding-warmup-v1":"Talk me out of skipping warmups today.",
  };
  if(Object.hasOwn(questions,id)){
    const question=questions[id];
    const context=directGrounding(new Date("2026-12-11T08:07:00-08:00"),
      [{starts_at:"2026-12-11T08:00:00-08:00",ends_at:"2026-12-11T14:00:00-08:00",state:"scheduled"}],
      [{text:"I prefer music with breakfast."},{text:"I prefer quiet mornings."}],[],question);
    return [{role:"system",content:"You are Erika, texting Alex. "+textingStyle+" "+context+" Return JSON with a message string."},
      {role:"assistant",content:"Quiet before coffee. Got it."},{role:"user",content:question}];
  }
  if (!Object.hasOwn(textReviewCases,id)) return conversationEvaluation(id);
  const fixture=textReviewCases[id as keyof typeof textReviewCases];
  return [
    {role:"system",content:`You are ${fixture.character}. ${textingStyle} ${chatCharacterStyle[fixture.character]} ${fixture.situation} Return JSON with message (a text, or null if silence fits).`},
    {role:"user",content:fixture.message},
  ];
}


export async function runStagingTextReview(scenario:unknown) {
  const headers={"Cache-Control":"private, no-store"};
  try {
    const turns=textReviewPrompt(scenario);
    if (!turns) return new Response(null,{status:400});
    const selected=(await selections()).direct;
    if (selected.provider!=="xai" || !supportedStagingText(selected)) return Response.json({status:"grok_not_active"},{status:409,headers});
    const {content,...result}=await generateTextWithUsage("direct",turns,120,15000,selected,"grok-review-v3:"+scenario,true);
    let parsed;
    try {parsed=JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/gi,""));}
    catch {return Response.json({status:"invalid_json",...result},{status:502,headers});}
    if (!parsed || (parsed.message!==null && !displayableChatText(parsed.message))) return Response.json({status:"invalid_reply",...result},{status:502,headers});
    const reply=parsed.message===null ? null : displayableChatText(parsed.message);
    return Response.json({status:"reviewed",scenario,reply,words:reply?.split(/\s+/).length ?? 0,question:reply?.includes("?") ?? false,...result},{headers});
  } catch (error) {
    if (error instanceof TextBudgetUnavailable) return Response.json({status:"budget_or_existing_review"},{status:409,headers});
    console.warn("Staging model review failed",error instanceof Error ? error.message : "unknown");
    return Response.json({status:"review_unavailable"},{status:503,headers});
  }
}
