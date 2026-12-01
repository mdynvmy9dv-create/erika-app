import {ownerDestination} from "@/lib/owner-destination";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string; next?:string }> }) {
  if (process.env.VERCEL_ENV !== "preview") notFound();
  const { error, next } = await searchParams;
  return <main className="chat-shell user-surface auth-screen">
    <form action="/auth/owner" method="post" className="ios-group auth-form user-form">
      <input name="next" type="hidden" value={ownerDestination(next)}/>
      <span className="surface-mark" aria-hidden="true">E</span>
      <h1>Sign in to Erika</h1>
      <label className="grid gap-1">Username
        <input name="username" autoComplete="username" autoCapitalize="none" defaultValue="erika" required />
      </label>
      <label className="grid gap-1">Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p role="alert" className="text-red-300">That password didn’t match. Use the password you saved for Erika in Vercel.</p>}
      <button className="glass-primary">Sign in</button>
    </form>
  </main>;
}
