export const ERIKA_PHOTO_VERSION = "4bad9e6b5d56fafc94e485713e811282ac2102a3f5df5da22fa95c3099daf236";

export function erikaPhotoPrediction(prompt: string) {
  const trigger = "ERIKAFINAL";
  const modelPrompt = /\bERIKAFINAL\b/.test(prompt) ? prompt : `${trigger}, ${prompt}`;

  return {
    version: ERIKA_PHOTO_VERSION,
    input: { prompt: modelPrompt },
  };
}
