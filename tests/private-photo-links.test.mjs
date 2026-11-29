import assert from "node:assert/strict";
import test from "node:test";
import {miaPortraitCandidates,isAppearanceReview,miaPortraitName} from "../lib/appearance-gallery.ts";
import {historyPhoto,photoBucket,photoPath} from "../lib/photo-access.ts";

test("private legacy images use the owner route without signed URL tokens",()=>{
  const project="https://staging.example";
  const object=`/storage/v1/object/sign/${photoBucket}/track-day%2Ejpg?token=expired`;
  assert.equal(historyPhoto(project+object,project),photoPath("track-day.jpg"));
  assert.equal(historyPhoto("https://outside.example"+object,project),"https://outside.example"+object);
  const nested=`${project}/storage/v1/object/sign/${photoBucket}/album%2Fphoto.jpg?token=expired`;
  assert.equal(historyPhoto(nested,project),nested);
});

test("the two Mia portrait candidates resolve through the private appearance bucket",()=>{
  for (const {name} of miaPortraitCandidates) {
    assert.equal(miaPortraitName(name),name);
    assert.equal(isAppearanceReview(name),true);
  }
  assert.equal(miaPortraitName("other-portrait.jpg"),undefined);
  assert.equal(miaPortraitName("/api/photos/"+miaPortraitCandidates[0].name),undefined);
});
