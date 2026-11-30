type PhotoShare = Pick<Navigator,"canShare"|"share">;

export async function saveViewerPhoto(
  photo:{file:File;url:string},
  sharing:Partial<PhotoShare>,
  options:{nativeOnly:boolean;download:(url:string,name:string)=>void},
):Promise<"shared"|"downloaded"|"cancelled"|"unavailable"> {
  const files={files:[photo.file]};
  try {
    if (sharing.share && sharing.canShare?.(files)) {
      // Invoke from the tap itself so Safari retains transient user activation.
      await sharing.share(files);
      return "shared";
    }
    if (!options.nativeOnly && photo.url.startsWith("blob:")) {
      options.download(photo.url,photo.file.name);
      return "downloaded";
    }
  } catch (error) {
    if (error instanceof Error && error.name==="AbortError") return "cancelled";
  }
  return "unavailable";
}
