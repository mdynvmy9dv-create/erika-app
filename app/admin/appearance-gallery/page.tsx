import {headers} from "next/headers";
import {notFound,redirect} from "next/navigation";
import Link from "next/link";
import {appearanceGalleryPath,appearanceReviewPhotos} from "@/lib/appearance-gallery";
import {requireOwner} from "@/lib/owner-auth";
import {readPrivatePhoto} from "@/lib/private-photo-store";

export const dynamic = "force-dynamic";

export default async function AppearanceGallery() {
  if (process.env.VERCEL_ENV !== "preview") notFound();
  const denied = requireOwner(new Request("https://gallery.invalid",{headers:await headers()}));
  if (denied?.status===401) redirect("/sign-in?next="+encodeURIComponent(appearanceGalleryPath));
  if (denied) throw Error("Owner access is unavailable.");
  const photos = await Promise.allSettled(appearanceReviewPhotos.map(photo=>readPrivatePhoto(photo.name)));
  return <main className="min-h-dvh bg-black p-5 text-white">
    <div className="mx-auto max-w-4xl">
      <Link href="/admin" className="text-sm text-blue-400">‹ Owner dashboard</Link>
      <h1 className="mb-5 mt-3 text-3xl font-semibold">Appearance review</h1>
      <ul className="grid gap-5 sm:grid-cols-3">
        {appearanceReviewPhotos.map((photo,index)=>{
          const image = photos[index];
          return <li key={photo.name} className="min-w-0 rounded-2xl bg-neutral-900 p-3">
            <h2 className="mb-2 text-lg font-medium">{photo.title}</h2>
            {image.status==="fulfilled" ? <>
              {/* Inline the authorized bytes to avoid a second authentication request for each preview. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="mx-auto max-h-[70dvh] w-full rounded-lg object-contain"
                alt={photo.title} src={`data:${image.value.contentType};base64,${Buffer.from(image.value.bytes).toString("base64")}`}/>
              <a className="mt-3 block rounded-xl bg-blue-600 px-4 py-2 text-center text-white"
                href={`/api/photos/${photo.name}?download=1`}>Download</a>
            </> : <p role="status">This private image could not be loaded. Reload the gallery to retry.</p>}
          </li>;
        })}
      </ul>
    </div>
  </main>;
}
