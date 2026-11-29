export const appearanceGalleryPath = "/admin/appearance-gallery";
export const appearanceReviewPhotos = [
  {name:"authorized-review-bella_solo-61918d47.webp", title:"Bella’s solo portrait"},
  {name:"appearance-review-erika-2e2bb886.webp", title:"Erika’s control portrait"},
  {name:"appearance-review-pair-2e2bb886.webp", title:"Erika and Bella pair test (identity overlap)"},
] as const;

export function isAppearanceReview(name:string) {
  return name==="contact-mia-approved.jpg" || Boolean(miaPortraitName(name)) || appearanceReviewPhotos.some(photo=>photo.name===name);
}

export const miaPortraitCandidates = [
  {name:"studio-reference-17cd7d60-3e9f-e24a-4880-6a5617155b0b.jpg",title:"Mia portrait A"},
  {name:"studio-reference-f9d6702b-3acb-9924-122a-4bedc0997312.jpg",title:"Mia portrait B"},
] as const;

export function miaPortraitName(name:unknown) {
  return miaPortraitCandidates.find(candidate=>candidate.name===name)?.name;
}
