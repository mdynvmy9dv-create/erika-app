# Staging photography configuration assessment

Verified November 30, 2026. Everyday iPhone v2 and the three approved Replicate pins remain active.

## Pinned identities

| Character | Model | Exact version | Trigger | Checker supported | API default | App | Effective |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Erika | mdynvmy9dv-create/appone | 2e2bb88657f2b36356fe90276ba5094045abc973845231abb73b23660b8ff11a | ERIKAV2 | Yes | Enabled | Inherited | Enabled |
| Bella | mdynvmy9dv-create/erikafinal | 61918d470edd391fed22c37a25de3698919239a9e9e13609549881ec932d4d00 | ERIKAFINAL | Yes | Enabled | Inherited | Enabled |
| Mia | mdynvmy9dv-create/mia-v1 | 151fcb35cf6b8364bd4229ee34d1fa3afa415de26374b4b614e7c0fd9c83b200 | MIAV1 | Yes | Enabled | Explicitly enabled | Enabled |

Each version exposes the Boolean `disable_safety_checker`. Its default is `false`, which keeps the checker enabled. Stored request bodies matched the saved configuration for all three. Replicate still returned historical status and version for sampled predictions, but the original provider input was no longer present. Effective values for these predictions use the saved submission plus the corresponding pinned schema, with the evidence source recorded.

All three are configured for LoRA 1.0, guidance 3.5, 28 steps, one output and 9:16. All resolve to FLUX dev mode and approximately 1 MP. Erika and Bella inherit WebP. Mia explicitly selects JPEG and a 1 MP target. A 1 MP target specifies an approximate pixel count rather than fixed dimensions.

## Path differences and safeguards

- Queued chat and opt-in spontaneous photos use the same character configuration and phone-photo preset. Grok's optional planning step returns camera, framing and subject. The composer resolves those choices against the current request. It can fall back to a local plan. Grok's selected text-provider route is subject to its own provider policies. No custom moderation guidelines are sent by this app.
- The old scheduled photo path uses Erika's active pin. The legacy direct route uses the active solo pin, and only its Erika staging request/default branch uses the phone-photo composer. Explicit legacy prompts can use a different composition path. Those older routes do not consistently preserve the actual submitted input in the job trace.
- Appearance Studio's preview compiles a prompt without rendering. Its fixed-seed comparison queue stores a single-output request and rejects an explicitly disabled checker. The model editor rejects such configurations on save or activation. The queued app checks approval, identity availability, budget, result status and private storage. This inspection did not establish a separate image moderation service in the app.
- Replicate enables the checker for web predictions of the relevant base models and derived fine-tunes. The web interface is therefore a separate observation from the API payload. A model inference setting does not determine provider policy or license permissions.
- Sources: [Replicate safety checking](https://replicate.com/docs/topics/predictions/safety-checking), [Acceptable Use Policy](https://replicate.com/acceptable-use-policy), [Terms of Service](https://replicate.com/terms/), [API retention](https://replicate.com/docs/topics/predictions/data-retention), [Pricing](https://replicate.com/pricing), [xAI Acceptable Use Policy](https://x.ai/legal/acceptable-use-policy).

## Content evidence

Ordinary photography has delivered for Erika, Bella and Mia. Historical requests mentioning lingerie also produced stored outputs for each, but the submissions included conflicting saved wardrobe instructions and do not verify that the requested garment was depicted. Replicate documents that the checker is intended to block nudity and unsafe images, and that false positives are possible. Separate permission or verified output capability for nonsexual nudity and sexually explicit imagery was not established for any of these private pins. Neither category was tested. All applicable usage restrictions and safety settings remain in place.

For the earlier 11 exact queued submissions, the original request reached the payload in every case. Four requests carried conflicting wardrobe, and three Erika requests had a prediction ID and recorded provider failure. One other request stopped at budget admission, and one stopped as unavailable before submission. Older traces do not identify Grok's original suggestion or establish whether provider failures came from a checker, model limits, provider policy or a technical error. Provider failures should remain unattributed unless a retained response supplies evidence.

## Corrections and follow-up

The owner diagnostics separate saved, default and effective settings, show a bounded parameter snapshot and distinguish reserved budget from invoices. Exact provider billing has not been reconciled. A private assessment batch uses synthetic swimsuit portrait prompts and the ordinary queued planner, approved model settings and common seed. Its outputs are excluded from personal chat and gallery queries. Use these originals and approved references for a blinded visual check of face, clothing, and framing before changing model or LoRA settings.

Still open: trace parity for legacy direct and daily paths, a unified photo studio and image provider abstraction, isolated multi-character and room photo composition, synthetic stateful evaluations, outstanding messaging and autonomy, and isolated private-image backup recovery.

## Controlled swimsuit batch

| Character | Grok camera advice | Submitted composition | Provider outcome |
| --- | --- | --- | --- |
| Erika | Candid | Candid, waist-up, character | Accepted, then failed after 8.07 seconds |
| Bella | Candid | Candid, waist-up, character | Succeeded and stored a private WebP original |
| Mia | Rear camera | Candid, waist-up, character | Succeeded and stored a private JPEG original |

Every payload preserved the requested navy one-piece swimsuit and omitted the synthetic saved jeans. Every job used seed 62741, Everyday iPhone v2, the approved version and its existing enabled checker configuration. This verifies prompt adherence and private delivery, with visual garment accuracy and facial fidelity still to be reviewed. Mia's conflicting camera suggestion was overridden by the explicit request. A follow-up composer correction now also extracts the imperative “face the camera” as an explicit pose and avoids combining it with an unposed activity instruction. No second paid comparison was initiated.

The authoritative ledger started at $4.2226812 available and ended the batch at $3.4714044 under the $10 cap. The batch reserved $0.75 for images and recorded $0.0012768 in Grok planning charges. Replicate invoice amounts remain unverified.

## Verified results

The retained Replicate errors for the current Erika swimsuit attempt and three earlier Erika prediction failures contained safety-related language. None supplied a standardized code or identified the exact moderation layer. This narrows the cause to a provider-reported safety outcome without attributing it to the app, the Grok planner or a specific checker stage. The budget and unavailable records stopped before provider acceptance and are separate events.

The [exact protected staging run](https://github.com/mdynvmy9dv-create/erika-app/actions/runs/46505206813) passed on `bc3cca7`. It confirmed all three checker readings in the owner diagnostics, decoded the two protected assessment originals at 768 × 1344 each, and verified the batch stayed out of personal timelines and the photo gallery. Browser assertions covered playback of the existing save and return flow. Photo face, pose and garment appearance still require visual review against the approved references.
