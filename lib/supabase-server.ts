import {fixtureDatabaseHeaders,fixtureUnitTest} from "./fixture-preview.ts";
import process from "node:process";
export function supabaseServerKey() {
  if (fixtureUnitTest()) return process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return process.env.ERIKA_FIXTURE_GATEWAY_TOKEN?.trim();
}

export function supabaseAuthHeaders(key: string): Record<string, string> {
  return key.startsWith("sb_secret_")
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };
}


export function supabaseFixtureHeaders(key: string): Record<string, string> {
  if (fixtureUnitTest()) return supabaseAuthHeaders(key);
  return {...fixtureGatewayAuth(key), ...fixtureDatabaseHeaders()};
}

export function fixtureGatewayAuth(key: string): Record<string, string> {
  const anon = process.env.ERIKA_FIXTURE_ANON_JWT;
  if (!anon) throw Error("Fixture gateway JWT unavailable");
  return {Authorization: "Bearer " + anon, apikey: anon, "x-erika-fixture-gateway": key};
}
