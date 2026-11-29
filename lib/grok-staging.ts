import type {Selection} from "./model-router.ts";

export const stagingGrok="grok-4.3";
export function supportedStagingText(selection:Selection) {
  return (selection.provider==="xai" && selection.model===stagingGrok) ||
    (selection.provider==="openai" && selection.model==="gpt-4o-mini");
}

export function scheduledTextReservation(selection:Selection) {
  return selection.provider==="xai" ? 2 : 1;
}

export const ticksPerCent = 100_000_000;

export function grok43Reservation(messages:readonly {role:string;content:string}[],maxTokens:number) {
  // Byte count bounds ordinary UTF-8 tokenization. Allow extra system/chat
  // framing per turn and a 25% buffer. Never assume a cache discount.
  const bytes=new TextEncoder().encode(JSON.stringify(messages)).byteLength;
  const inputUpper=bytes+64*messages.length+256;
  return Math.ceil((inputUpper*12_500+maxTokens*25_000)*1.25);
}
