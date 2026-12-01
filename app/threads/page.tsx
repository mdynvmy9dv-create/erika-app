import {isSocialThread} from "@/lib/social-threads";
import ThreadsView from "./threads-view";
import ErikaChat from "../erika-chat";
import {RememberConversation} from "../message-resume";

export default async function ThreadsPage({searchParams}:{searchParams:Promise<{chat?:string}>}) {
  const {chat} = await searchParams;
  if (chat==="erika") return <><RememberConversation thread="erika"/><ErikaChat/></>;
  const thread = isSocialThread(chat) ? chat : undefined;
  const allowReplyRetry=process.env.VERCEL_ENV==="preview" &&
    process.env.SUPABASE_URL?.replace(/\/$/,"")==="https://mvkpgxqpcwsrdiqywohk.supabase.co";
  return <>{thread && <RememberConversation thread={thread}/>}
    <ThreadsView key={thread ?? "directory"} thread={thread} allowReplyRetry={allowReplyRetry}/></>;
}
