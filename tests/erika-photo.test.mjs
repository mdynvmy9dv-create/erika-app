import assert from "node:assert/strict";
import { test } from "node:test";
import { erikaPhotoPrediction } from "../lib/erika-photo.ts";

test("selects the trained Erika version and preserves prompt text and order", () => {
  const prompt = "Photorealistic mirror selfie of Erika. She stands sideways. Light-blue skinny jeans.";
  assert.deepEqual(erikaPhotoPrediction(prompt), {
    version: "4bad9e6b5d56fafc94e485713e811282ac2102a3f5df5da22fa95c3099daf236",
    input: { prompt: `ERIKAFINAL, ${prompt}` },
  });

  const triggeredPrompt = `ERIKAFINAL, ${prompt}`;
  assert.equal(erikaPhotoPrediction(triggeredPrompt).input.prompt, triggeredPrompt);
});
