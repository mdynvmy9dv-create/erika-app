import assert from "node:assert/strict";
import {test} from "node:test";
import {displayableChatText} from "../lib/chat-text.ts";
import {looksLikePhotoRequest} from "../lib/photo-request-intent.ts";
import {parseSocialReply} from "../lib/social-threads.ts";
import {chooseOutfit} from "../lib/wardrobe.ts";

test("natural photo requests stay separate from conversational replies",()=>{
  assert.ok(looksLikePhotoRequest("Send me a pic now that you’ve changed."));
  assert.ok(looksLikePhotoRequest("A selfie?"));
  assert.ok(!looksLikePhotoRequest("I liked that photo."));
  assert.ok(!looksLikePhotoRequest("[Staging photo guard check] Please reply with a short hello."));
  assert.ok(!looksLikePhotoRequest("Can you describe that photo?"));
  assert.ok(looksLikePhotoRequest("Could you show me a quick mirror selfie?"));
  assert.ok(looksLikePhotoRequest("Can I see another photo?"));
  assert.equal(displayableChatText("Erika is standing in her bedroom. Bright camera lighting."),"");
  assert.equal(displayableChatText("One sec babe ❤️"),"One sec babe ❤️");
  assert.throws(()=>parseSocialReply('{"photo_direction":"bedroom lighting"}',"send a pic"));
});
test("gym outfit rejects boots accidentally tagged for gym",()=>{
  const item=(slot,name)=>({id:slot,slot,name,style:name,approved:true,occasions:["gym"],weather:[]});
  const outfit=chooseOutfit({items:[item("top","Athletic tee"),item("bottom","Gym leggings"),item("shoes","Black boots with plush cuffs")],
    outfits:[],preferences:[]},"2026-11-29","gym","cool",null);
  assert.equal(outfit.description,"Athletic tee, Gym leggings");
});
