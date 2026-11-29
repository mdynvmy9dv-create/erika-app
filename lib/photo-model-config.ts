import { companionDb, companionRpc } from "./companion-storage.ts";
import { originalPhotoConfig, parsePhotoConfig, type PhotoConfig, type PhotoRevision } from "./erika-photo.ts";

export async function photoConfigHistory() {
  const [settings, revisions] = await Promise.all([
    companionDb<{config_id:number}[]>("erika_photo_model_active?id=eq.1&select=config_id"),
    companionDb<PhotoRevision[]>("erika_photo_model_configs?select=*&order=id.desc&limit=100"),
  ]);
  return { activeId: settings[0]?.config_id, revisions };
}

export async function activePhotoConfig(): Promise<PhotoConfig> {
  try {
    const [row] = await companionDb<{erika_photo_model_configs:PhotoConfig}[]>(
      "erika_photo_model_active?id=eq.1&select=erika_photo_model_configs(model,version,trigger,parameters,label)"
    );
    const config = parsePhotoConfig(row?.erika_photo_model_configs);
    if (!config) throw Error("Photo configuration is invalid");
    return config;
  } catch (error) {
    // Older installations can still serve their original model before the migration.
    if (error instanceof Error && error.message === "Companion storage returned HTTP 404") return originalPhotoConfig;
    throw error;
  }
}

export async function activatePhotoVersion(id: number) {
  await companionDb("erika_photo_model_active?id=eq.1", {
    method:"PATCH", body:JSON.stringify({config_id:id}),
  });
}

export function savePhotoVersion(config: PhotoConfig) {
  return companionRpc<number>("erika_save_photo_config",{config});
}
