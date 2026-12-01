import {fixtureGateway,fixtureUnitTest} from "./fixture-preview.ts";
import process from "node:process";
import {supabaseFixtureHeaders, supabaseServerKey} from "./supabase-server.ts";

export async function companionDb<T>(path: string, options: RequestInit = {}): Promise<T> {
  const key = supabaseServerKey();
  const url = fixtureGateway();
  if (!key || !url) throw Error("Companion storage unavailable");
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  for (const [name, value] of Object.entries(supabaseFixtureHeaders(key))) headers.set(name, value);
  const response = await fetch(url.replace(/\/$/, "") + "/rest/v1/" + path, {
    ...options, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: fixtureUnitTest() ? {...supabaseFixtureHeaders(key), "Content-Type": "application/json", ...options.headers} : headers,
  });
  if (!response.ok) throw Error("Companion storage returned HTTP " + response.status);
  return (response.status === 204 ? undefined : await response.json()) as T;
}
export function companionRpc<T>(name: string, args: object) {
  return companionDb<T>("rpc/" + name, { method: "POST", body: JSON.stringify(args) });
}
