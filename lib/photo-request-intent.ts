const photoNoun = "(?:photo|pic|picture|selfie)s?";
const standalonePhoto = new RegExp("^\\s*(?:(?:a|an|one more|another)\\s+)?"+photoNoun+"[?.!]?\\s*$","i");
const photoRequest = new RegExp(
  "\\b(?:send|show|take|snap|get|see|want)(?:\\s+(?:me|us|a|an|the|your|another|one|more|new|quick|cute|nice|casual|mirror|full-body|candid|recent|gym|outfit)){0,6}\\s+"+photoNoun+"\\b","i",
);

export function looksLikePhotoRequest(text:string) {
  return standalonePhoto.test(text) || photoRequest.test(text);
}

export function gymOutfitRequested(text:string) {
  return /\b(?:gym|workout|exercise|training)\s+(?:clothes|gear|outfit|wear)\b/i.test(text);
}

export function gymOutfitChangeRequested(text:string) {
  return gymOutfitRequested(text) && /\b(?:change|switch|put on|get dressed)\b/i.test(text);
}
