import {gymOutfitRequested} from "./photo-request-intent.ts";
import type { VisualEnvironment } from "./visual-environments.ts";
import type { Wear } from "./wardrobe.ts";

const locations:Record<Wear["occasion"],string> = {
  work:"Inside Erika’s Portland coffee shop, near the counter and espresso station.",
  gym:"Inside Erika’s gym, with exercise equipment and a full-length mirror.",
  lounge:"At Erika’s home in Portland. Keep the established home furnishings consistent.",
  casual:"In Erika’s everyday Portland surroundings.",
  evening:"At the evening outing, with the venue cues from the scene description.",
  swim:"At the swimming venue specified in the scene.",
};

export function currentPhotoScene(prompt:string, outfit:Wear | null, environment?:VisualEnvironment | null) {
  if (!outfit && !environment) return prompt;
  return [
    prompt,
    environment ? "Current setting: " + environment.name + ". " + environment.description : outfit ? "Current setting: " + locations[outfit.occasion] : "",
    outfit?.reason ? "Current activity: " + outfit.reason + "." : "",
    outfit ? "Current outfit: " + outfit.description + "." : "",
  ].filter(Boolean).join("\n");
}

export function photoCameraDirection(scene:string) {
  if (/\bmirror\b/i.test(scene)) return "Vertical 9:16 mirror selfie. Frame from the mirror’s perspective. One phone held near shoulder height to one side of the face, face unobstructed, one consistent reflection.";
  if (/\bselfie\b/i.test(scene)) return "Vertical 9:16 front-camera selfie at arm’s length, camera near eye level. The recording phone stays outside its own frame.";
  return "Vertical 9:16 candid photograph, camera at natural eye level. Frame the activity and surroundings, keep any phone placement consistent with the scene.";
}

export function requestedPhotoScene(request:string, direction:string, outfit:Wear | null, environment?:VisualEnvironment | null) {
  const gymClothes = gymOutfitRequested(request);
  const changesClothing = gymClothes || /\b(?:wear(?:ing)?|dressed|change|outfit|top|jeans|leggings|shorts|dress|shirt|hoodie|shoes|cap|hat)\b/i.test(request);
  const changesLocation = /\b(?:in|at|inside|outside|from|by)\s+(?:(?:your|the|our|a)\s+)?(?:bedroom|bathroom|gym|kitchen|work|car|park|living room|coffee shop)\b/i.test(request);
  return [
    "Photo request (highest priority): " + request,
    direction ? "Photographic direction: " + direction : "",
    gymClothes && !/\b(?:leggings|shorts|sports bra|tank|shirt)\b/i.test(request)
      ? "Wear an athletic top, workout leggings or shorts, and trainers. Skip street clothes and accessories unless explicitly requested."
      : "",
    (gymClothes || outfit?.occasion==="gym") && !/\b(?:boots?|heels?|slippers?)\b/i.test(request)
      ? "Use athletic trainers, without boots, heels, plush cuffs or accessories from an earlier outfit."
      : "",
    !changesClothing && outfit ? "Continuity outfit: " + outfit.description : "",
    !changesLocation && environment ? "Established setting: " + environment.name + ". " + environment.description : "",
    "Casual phone photo shared in a text. Natural posture, available light, spontaneous expression and everyday framing.",
  ].filter(Boolean).join("\n");
}
