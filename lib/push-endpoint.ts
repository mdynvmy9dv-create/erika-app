export function validPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1500) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
      (url.hostname === "fcm.googleapis.com" || url.hostname === "updates.push.services.mozilla.com" ||
       url.hostname.endsWith(".push.apple.com"));
  } catch { return false; }
}
