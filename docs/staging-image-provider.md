# Staging image provider

Set these values in the Canadian staging project's Supabase Edge Function secrets. The erika-life worker reads them at runtime. Keep credentials and signed model URLs out of browser configuration, logs, and Git.

| Setting | Value |
| --- | --- |
| IMAGE_PROVIDER | Defaults to replicate. Set to fal to route new requested and scheduled chat photos through fal-ai/flux-lora. |
| FAL_KEY | Worker credential for fal queue submission, status and results. |
| FAL_LORA_ERIKA_URL, FAL_LORA_BELLA_URL, FAL_LORA_MIA_URL | HTTPS model-weight URLs accessible to fal for each approved character identity. |
| FAL_LORA_ERIKA_SCALE, FAL_LORA_BELLA_SCALE, FAL_LORA_MIA_SCALE | Optional numeric override per character. Defaults to the identity's configured lora_scale, then 1. |

Configure credentials and all enabled characters' weights before opting in. The worker carries the composed prompt into a 576 × 1024 portrait and maps the staging identity's approved checker setting to fal. Existing Replicate credentials also support the photography studio's schema lookup. Replicate-specific model audits and portrait calibration keep their native transport.

To roll back, set IMAGE_PROVIDER to replicate. Keep both provider credentials available until pending requests finish. The saved prediction ID selects the original queue for polling and storage retries. An uncertain submission stops without a second paid submission. Mocked verification requires no live keys.

## Erika-only trial

Keep IMAGE_PROVIDER unset or set to replicate. Configure FAL_KEY and FAL_LORA_ERIKA_URL in staging, then set IMAGE_PROVIDER_ERIKA to fal. This applies to new requested and scheduled Erika jobs. Remove the override to end the trial. Pending jobs retain their original transport.

The staging Erika pilot can stream the approved Replicate archive member through the worker's weights route. It forwards validated byte ranges against the pinned archive ETag and returns only the safetensors member. Treat its unlisted URL like the original download link. With both provider secrets unset, the service-only erika_weight_pilot row opts Erika into fal when enabled. Disable that row or set IMAGE_PROVIDER_ERIKA=replicate to stop new fal jobs. No credentials or archive download links belong in Git.
