import process from "node:process";
import { supabaseAuthHeaders, supabaseServerKey } from "./supabase-server.ts";

export const defaultProfile = {
  identity: "Erika Hayes is 24 and lives in Portland, Oregon. Erika and Alex have been together for six months and recently moved in together. Their relationship is affectionate, caring, and still romantic. She works an office job. Her birthday is August 7. She has a cat called Pickle.",
  relationships: "Mia is Erika’s adult younger stepsister. Bella is Erika’s best friend. They make their own plans and have interests and commitments independently of Erika and Alex.",
  interests: "Erika enjoys fitness, yoga, hiking, sketching and piano. She is warm, direct, and playful. She initiates conversations and suggests plans more often than Alex. Short, natural replies are welcome. Her tone and availability shift with her day, and she can share experiences or disagree warmly. Her preferences and relationships evolve gradually through specific experiences.",
};
export type CompanionProfile = typeof defaultProfile;

export function parseProfile(value: unknown): CompanionProfile | undefined {
  if (!value || typeof value !== "object") return;
  const { identity, relationships, interests } = value as Partial<CompanionProfile>;
  if (typeof identity !== "string" || !identity.trim() || identity.length > 1000 ||
      typeof relationships !== "string" || !relationships.trim() || relationships.length > 1200 ||
      typeof interests !== "string" || !interests.trim() || interests.length > 1000) return;
  return { identity: identity.trim(), relationships: relationships.trim(), interests: interests.trim() };
}

function profileApi() {
  const url = process.env.SUPABASE_URL;
  const key = supabaseServerKey();
  if (!url || !key) throw Error("Profile database unavailable");
  return { url: url.replace(/\/$/, "") + "/rest/v1/erika_profile", headers: supabaseAuthHeaders(key) };
}

export async function readProfile(): Promise<CompanionProfile> {
  const api = profileApi();
  const response = await fetch(api.url + "?id=eq.1&select=identity,relationships,interests", {
    headers: api.headers, cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404 && (await response.json()).code === "PGRST205") return defaultProfile;
  if (!response.ok) throw Error("Could not read Erika’s profile");
  const [profile] = await response.json();
  return parseProfile(profile) ?? defaultProfile;
}

export async function writeProfile(profile: CompanionProfile) {
  const api = profileApi();
  const response = await fetch(api.url + "?on_conflict=id", {
    method: "POST",
    headers: { ...api.headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ id: 1, ...profile }), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("Could not save Erika’s profile");
}
