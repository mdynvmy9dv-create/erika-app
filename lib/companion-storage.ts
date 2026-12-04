import {AsyncLocalStorage} from "node:async_hooks";
import process from "node:process";
import {supabaseAuthHeaders, supabaseServerKey} from "./supabase-server.ts";

export type CompanionStorage = <T>(path:string, options:RequestInit)=>Promise<T>;
const storageScope=new AsyncLocalStorage<CompanionStorage>();

export function withCompanionStorage<T>(storage:CompanionStorage, run:()=>Promise<T>) {
  return storageScope.run(storage,run);
}

export async function companionDb<T>(path: string, options: RequestInit = {}): Promise<T> {
  const scoped=storageScope.getStore();
  if (scoped) return scoped<T>(path,options);
  const key = supabaseServerKey();
  const url = process.env.SUPABASE_URL;
  if (!key || !url) throw Error("Companion storage unavailable");
  const response = await fetch(url.replace(/\/$/, "") + "/rest/v1/" + path, {
    ...options, cache: "no-store", redirect: "error", signal: options.signal ?? AbortSignal.timeout(12000),
    headers: { ...supabaseAuthHeaders(key), "Content-Type": "application/json", ...options.headers },
  });
  if (!response.ok) throw Error("Companion storage returned HTTP " + response.status);
  return (response.status === 204 ? undefined : await response.json()) as T;
}
export function companionRpc<T>(name: string, args: object, signal?: AbortSignal) {
  return companionDb<T>("rpc/" + name, { method: "POST", body: JSON.stringify(args), signal });
}
