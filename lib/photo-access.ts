export const photoBucket = process.env.ERIKA_PHOTO_BUCKET || "erika-photos";

export function validPhotoName(name: string) {
  return /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:jpg|jpeg|png|webp)$/i.test(name);
}

export function photoPath(name: string) {
  return "/api/photos/" + encodeURIComponent(name);
}

export function historyPhoto(image: unknown, project: string | undefined) {
  if (typeof image !== "string" || !project) return image;
  const base = project.replace(/\/$/, "") + "/storage/v1/object/";
  const prefix = ["public","sign","authenticated"].map(mode=>base+mode+"/"+photoBucket+"/")
    .find(path=>image.startsWith(path));
  if (!prefix) return image;
  try {
    const name=decodeURIComponent(image.slice(prefix.length).split(/[?#]/,1)[0]);
    return validPhotoName(name) ? photoPath(name) : image;
  } catch {
    return image;
  }
}
