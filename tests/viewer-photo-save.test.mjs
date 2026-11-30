import assert from "node:assert/strict";
import test from "node:test";
import {saveViewerPhoto} from "../lib/save-viewer-photo.ts";

const picture=name=>({file:new File(["original bytes"],name,{type:"image/jpeg"}),url:"blob:https://preview.example/photo"});

test("repeated native downloads pass the original files directly without a navigation fallback",async()=>{
  const first=picture("erika.jpg");
  const second=picture("bella.jpg");
  const files=[];
  const share={
    canShare:({files})=>files.length===1 && files[0].type==="image/jpeg",
    share:({files:[file]})=>{files.push(file);return Promise.resolve();},
  };
  const options={nativeOnly:true,download:()=>assert.fail("Unexpected link activation")};
  const pending=saveViewerPhoto(first,share,options);
  assert.deepEqual(files,[first.file]);
  assert.equal(await pending,"shared");
  assert.equal(await saveViewerPhoto(second,share,options),"shared");
  assert.deepEqual(files,[first.file,second.file]);
});

test("cancelling, failing, or lacking native sharing on iPhone never opens a download link",async()=>{
  const options={nativeOnly:true,download:()=>assert.fail("Unexpected link activation")};
  const cancel={canShare:()=>true,share:async()=>{throw new DOMException("Cancelled","AbortError");}};
  const fail={canShare:()=>true,share:async()=>{throw new Error("Unavailable");}};
  assert.equal(await saveViewerPhoto(picture("one.jpg"),cancel,options),"cancelled");
  assert.equal(await saveViewerPhoto(picture("one.jpg"),fail,options),"unavailable");
  assert.equal(await saveViewerPhoto(picture("one.jpg"),{},options),"unavailable");
});

test("desktop download fallback only accepts a previously loaded object URL",async()=>{
  const photo=picture("one.jpg");
  const options={nativeOnly:false,download:(url,name)=>assert.deepEqual([url,name],[photo.url,photo.file.name])};
  assert.equal(await saveViewerPhoto(photo,{},options),"downloaded");
  assert.equal(await saveViewerPhoto({...photo,url:"https://preview.example/api/photos/one.jpg"}, {},options),"unavailable");
});
