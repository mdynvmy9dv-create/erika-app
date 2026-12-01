import process from "node:process";

// This verification branch is deliberately closed outside its dedicated Preview.
export const fixtureSchema = "erika_phase_fixture";
export function fixturePreviewReady() {
  return process.env.VERCEL_ENV === "preview"
    && process.env.VERCEL_GIT_COMMIT_REF === "verify/phase-01-02a-fixtures"
    && process.env.SUPABASE_URL?.replace(/\/$/, "") === "https://mvkpgxqpcwsrdiqywohk.supabase.co";
}

export function fixtureDatabaseHeaders(): Record<string, string> {
  if (!fixturePreviewReady()) throw Error("Fixture database requires its Canadian staging preview");
  return {"Accept-Profile": fixtureSchema, "Content-Profile": fixtureSchema};
}

export function fixtureUnitTest() {
  return !!process.env.NODE_TEST_CONTEXT && !process.env.VERCEL;
}

export function fixtureGateway() {
  if (fixtureUnitTest()) return process.env.SUPABASE_URL?.replace(/\/$/, "");
  if (!fixturePreviewReady()) return undefined;
  return process.env.SUPABASE_URL!.replace(/\/$/, "") + "/functions/v1/erika-phase-fixture";
}
