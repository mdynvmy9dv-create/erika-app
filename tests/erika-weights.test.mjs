import test from "node:test";
import assert from "node:assert/strict";
import {weightRange,weightSize,weightUrl,serveWeights} from "../supabase/functions/erika-life/erika-weights.ts";

test("ranges are relative to the safetensors member, including suffix and last byte",()=>{
  assert.deepEqual(weightRange(null),[0,weightSize-1]);
  assert.deepEqual(weightRange("bytes=0-7"),[0,7]);
  assert.deepEqual(weightRange("bytes=-1"),[weightSize-1,weightSize-1]);
  assert.deepEqual(weightRange("bytes=10-"),[10,weightSize-1]);
  for (const invalid of ["bytes=2-1","bytes=-0","bytes=0-1,2-3","bytes=343805464-","bytes=-"]) assert.equal(weightRange(invalid),undefined);
});
test("unknown weight identifiers cannot trigger outbound fetches",async()=>{
  let attempts=0;
  const response=await serveWeights(new Request(weightUrl("unapprovedIdentifier")), "https://mvkpgxqpcwsrdiqywohk.supabase.co",()=>{attempts++});
  assert.equal(response.status,404);
  assert.equal(attempts,0);
});
