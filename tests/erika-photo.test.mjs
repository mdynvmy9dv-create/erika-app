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

test("dashboard configuration switches trigger and parameters without inheriting the legacy trigger", async () => {
  const {parsePhotoConfig} = await import("../lib/erika-photo.ts");
  const config = parsePhotoConfig({
    model:"owner/new-model",version:"a".repeat(64),trigger:"ERA.NEW",label:"Retrained",parameters:{aspect_ratio:"9:16",seed:123},
  });
  assert.ok(config);
  assert.deepEqual(erikaPhotoPrediction("ERIKAFINAL, casual portrait",config), {
    version:"a".repeat(64),input:{aspect_ratio:"9:16",seed:123,prompt:"ERA.NEW, casual portrait"},
  });
  assert.equal(erikaPhotoPrediction("ERA.NEW, other angle",config).input.prompt,"ERA.NEW, other angle");
  assert.equal(parsePhotoConfig({...config,parameters:{prompt:"override"}}),undefined);
});
