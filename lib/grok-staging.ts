import type {Selection} from "./model-router.ts";

export const stagingGrok="grok-4.3";
export function supportedStagingText(selection:Selection) {
  return (selection.provider==="xai" && selection.model===stagingGrok) ||
    (selection.provider==="openai" && selection.model==="gpt-4o-mini");
}

export function scheduledTextReservation(selection:Selection) {
  return selection.provider==="xai" ? 2 : 1;
}
