export const appearanceGalleryPath = "/admin/appearance-gallery";
export const appearanceReviewPhotos = [
  {name:"authorized-review-bella_solo-61918d47.webp", title:"Bella’s solo portrait"},
  {name:"appearance-review-erika-2e2bb886.webp", title:"Erika’s control portrait"},
  {name:"appearance-review-pair-2e2bb886.webp", title:"Erika and Bella pair test (identity overlap)"},
] as const;

export function isAppearanceReview(name:string) {
  return name==="contact-mia-approved.jpg" || appearanceReviewPhotos.some(photo=>photo.name===name);
}
