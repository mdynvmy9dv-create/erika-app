import process from "node:process";

export function directQueueEnabled() {
  return process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
}
