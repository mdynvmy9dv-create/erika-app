export function looksLikePhotoRequest(text:string) {
  return /\b(?:photo|pic|picture|selfie)s?\b/i.test(text) &&
    /\b(?:send|show|take|snap|see|want|can|could|please|another|let me see)\b|^\s*(?:a )?(?:photo|pic|picture|selfie)s?[?.!]?\s*$/i.test(text);
}

export function gymOutfitRequested(text:string) {
  return /\b(?:gym|workout|exercise|training)\s+(?:clothes|gear|outfit|wear)\b/i.test(text);
}

export function gymOutfitChangeRequested(text:string) {
  return gymOutfitRequested(text) && /\b(?:change|switch|put on|get dressed)\b/i.test(text);
}
