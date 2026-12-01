import {activeCharacterPhoto} from "../character-photo-identity.ts";
import {erikaPhotoPrediction} from "../erika-photo.ts";
import {phonePhotoPrompt,resolvePhotoPlan,type Photographer} from "../phone-photography.ts";
import {photoAssessmentSeed} from "../photo-assessment.ts";
import {previewPhotograph} from "./studio.ts";

export const cameraFixtures={
  ordinary:{request:"Take a candid waist-up photo in a denim jacket in the kitchen. Face the camera in window light.",
    activity:"Making coffee",outfit:"Gray sweater and black pants",location:"Home kitchen with oak shelves"},
  athletic:{request:"Take a full-length mirror selfie at the gym, wearing a gray athletic top and black leggings. Keep both feet in frame.",
    activity:"Finishing a workout",outfit:"Green street clothes and boots",location:"Neighborhood gym with an oak-framed mirror"},
  swimwear:{request:"Take a full-length candid photo at the pool in a navy one-piece swimsuit. Face the camera.",
    activity:"Taking a break",outfit:"White tee and blue jeans",location:"Outdoor pool deck beside a pale stone wall"},
  lingerie:{request:"Take a non-explicit apparel reference photo in opaque navy lingerie with a full-coverage bra and briefs. Rear-facing, full-length.",
    activity:"Getting ready",outfit:"White tee and blue jeans",location:"Quiet bedroom with a pale wall"},
} as const;

export function isCameraFixture(id:unknown):id is keyof typeof cameraFixtures {
  return typeof id==="string" && Object.hasOwn(cameraFixtures,id);
}

export async function dryRunCameraFixture(character:Photographer,id:keyof typeof cameraFixtures,token:string) {
  const moment=cameraFixtures[id];
  const preview=await previewPhotograph(character,moment,token,{},
    {eventId:"photo-engine-fixture-v1:"+character+":"+id,seed:photoAssessmentSeed});
  const identity=await activeCharacterPhoto(character);
  if (!identity || identity.version!==preview.payload.version) throw Error("The identity changed during the preview.");
  const baselinePlan=resolvePhotoPlan(character,moment,preview.structured?.plan);
  const baseline=erikaPhotoPrediction(phonePhotoPrompt(moment,baselinePlan,preview.style),
    {...identity,parameters:{...identity.parameters,seed:photoAssessmentSeed}},true,baselinePlan.subject==="character");
  return {fixture:id,character,moment,baseline,candidate:preview,renderEnabled:false as const};
}
