import assert from "node:assert/strict";
import {test} from "node:test";
import {appearanceReviewPhotos} from "../lib/appearance-gallery.ts";
import {readPrivatePhoto} from "../lib/private-photo-store.ts";
import {createOwnerSession,requireOwner} from "../lib/owner-auth.ts";

test("owner gallery rejects anonymous access and recognizes the owner session",t=>{
  const previous=process.env.ERIKA_OWNER_PASSWORD;
  const password="fixture-password-only-for-gallery-123";
  process.env.ERIKA_OWNER_PASSWORD=password;
  t.after(()=>{if(previous===undefined) delete process.env.ERIKA_OWNER_PASSWORD; else process.env.ERIKA_OWNER_PASSWORD=previous;});
  const gallery="https://preview.invalid/admin/appearance-gallery";
  assert.equal(requireOwner(new Request(gallery)).status,401);
  const cookie=createOwnerSession("erika",password).split(";")[0];
  assert.equal(requireOwner(new Request(gallery,{headers:{cookie}})),undefined);
});

test("all three saved images load from private storage and generic MIME is corrected",async t=>{
  const previous={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY};
  process.env.SUPABASE_URL="https://fixture.invalid/";
  process.env.SUPABASE_SECRET_KEY="sb_secret_gallery_fixture";
  t.after(()=>{
    if(previous.url===undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL=previous.url;
    if(previous.key===undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY=previous.key;
  });
  const bytes=new Uint8Array(Buffer.from("RIFF\x04\x00\x00\x00WEBP","binary"));
  let index=0;
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    assert.equal(url,"https://fixture.invalid/storage/v1/object/authenticated/erika-photos/"+appearanceReviewPhotos[index++].name);
    assert.equal(options.headers.apikey,"sb_secret_gallery_fixture");
    assert.equal(options.redirect,"error");
    return new Response(bytes,{headers:{"Content-Type":"application/octet-stream"}});
  });
  for(const photo of appearanceReviewPhotos){
    const original=await readPrivatePhoto(photo.name);
    assert.equal(original.contentType,"image/webp");
    assert.deepEqual(original.bytes,bytes);
  }
  assert.equal(index,3);
  await assert.rejects(readPrivatePhoto("../asset.webp"), {status:404});
});
