import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureDatabaseHeaders,fixturePreviewReady} from "../lib/fixture-preview.ts";

test("the fixture profile requires the exact preview branch and Canadian staging URL", () => {
  const values = {
    VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "verify/phase-01-02a-fixtures",
    SUPABASE_URL: "https://mvkpgxqpcwsrdiqywohk.supabase.co",
  };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env,values);
    assert.equal(fixturePreviewReady(),true);
    assert.deepEqual(fixtureDatabaseHeaders(),{
      "Accept-Profile":"erika_phase_fixture", "Content-Profile":"erika_phase_fixture",
    });
    for (const [key,wrong] of Object.entries({
      VERCEL_ENV:"production", VERCEL_GIT_COMMIT_REF:"dev/erika-2", SUPABASE_URL:"https://example.test",
    })) {
      process.env[key] = wrong;
      assert.equal(fixturePreviewReady(),false);
      assert.throws(fixtureDatabaseHeaders,/Canadian staging/);
      process.env[key] = values[key];
    }
  } finally {
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
