import {appearanceGalleryPath} from "@/lib/appearance-gallery";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string; next?:string }> }) {
  if (process.env.VERCEL_ENV !== "preview") notFound();
  const { error, next } = await searchParams;
  return <main className="grid min-h-screen place-items-center bg-black p-6 text-white">
    <form action="/auth/owner" method="post" className="grid w-full max-w-sm gap-4 rounded-2xl border border-neutral-800 bg-neutral-950 p-6">
      {next===appearanceGalleryPath && <input name="next" type="hidden" value={appearanceGalleryPath}/> }
      <h1 className="text-2xl font-semibold">Sign in to Erika</h1>
      <label className="grid gap-1">Username
        <input className="rounded border border-neutral-700 p-2" name="username" autoComplete="username" autoCapitalize="none" defaultValue="erika" required />
      </label>
      <label className="grid gap-1">Password
        <input className="rounded border border-neutral-700 p-2" name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p role="alert" className="text-red-300">That password didn’t match. Use the password you saved for Erika in Vercel.</p>}
      <button className="rounded bg-white p-2 font-medium text-black">Sign in</button>
    </form>
  </main>;
}
