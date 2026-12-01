import {isSocialThread} from "@/lib/social-threads";
import ThreadsView from "./threads-view";

export default async function ThreadsPage({searchParams}:{searchParams:Promise<{chat?:string}>}) {
  const {chat} = await searchParams;
  const thread = isSocialThread(chat) ? chat : undefined;
  const allowReplyRetry=process.env.VERCEL_ENV==="preview" &&
    process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
  return <ThreadsView key={thread ?? "directory"} thread={thread} allowReplyRetry={allowReplyRetry}/>;
}
