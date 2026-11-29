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
  if (typeof id!=="string" || !Object.hasOwn(textReviewCases,id)) return;
  const fixture=textReviewCases[id as keyof typeof textReviewCases];
  return [
    {role:"system",content:`You are ${fixture.character}. ${textingStyle} ${chatCharacterStyle[fixture.character]} ${fixture.situation} Return JSON with message (a text, or null if silence fits).`},
    {role:"user",content:fixture.message},
  ];
}
