import assert from "node:assert/strict";
import {test} from "node:test";
import {groupPhotosByDate,photoKey,photosForAlbum,privatePhotoLibrary} from "../lib/photo-library.ts";

test("the gallery admits private originals, filters albums and keeps deterministic ordering",()=>{
  const old={id:1,image:"/api/photos/old.webp",created_at:"2026-11-29T07:00:00Z"};
  const social={id:"b",thread:"bella",image_path:"/api/photos/studio.webp",delivered_at:"2026-11-29T09:00:00Z",origin:"camera"};
  const photos=privatePhotoLibrary([old,old,{...old,id:2,image:"https://example.invalid/public.webp"}],[social]);
  assert.deepEqual(photos.map(photo=>photo.id),["b",1]);
  assert.deepEqual(photosForAlbum(photos,"Camera"),photosForAlbum(photos,"Bella"));
  assert.deepEqual(photosForAlbum(photos,"Erika"),[old]);
  const format=new Intl.DateTimeFormat("en-US",{dateStyle:"long",timeZone:"America/Los_Angeles"});
  assert.deepEqual([...groupPhotosByDate(photos,format).keys()],["November 29, 2026","November 28, 2026"]);
});

test("each message retains navigable identity when two messages reference the same private file",()=>{
  const first={id:7,image:"/api/photos/original.webp",created_at:"2026-11-30T18:00:00Z"};
  const second={...first,id:8};
  const photos=privatePhotoLibrary([second,first],[]);
  assert.equal(photos.length,2);
  assert.notEqual(photoKey(photos[0]),photoKey(photos[1]));
});
