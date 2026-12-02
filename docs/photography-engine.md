# Photography engine on staging

## Pipeline audit

Chat and the opt-in autonomous queue snapshot the current outfit, recognized activity and persisted visual place. The baseline asks Grok once for camera, framing and subject and then composes locally. The old daily path repeats the baseline workflow. The legacy synchronous photo route still has a separate state composer and direct styles. The former Appearance Studio preview could compile more than one path but did not return a full structured scene. Group capture remains an identity-safe planning preview.

## Engine and rollout

The candidate asks the configured Grok route once for a bounded scene structure. The compiler prioritizes explicit camera and appearance requests over generated suggestions, carries forward the current outfit and visual place when applicable, and selects an ordered profile. The Replicate adapter applies the approved pin and identity trigger once, removes stray identity tokens, and validates actual input fields against the pinned model schema. Creative output cannot choose a provider, model, trigger or inference settings. Existing approved safety parameters, the queue authorization checks and the budget ledger still apply. There is no render operation in the dry-run path.

The owner-only Appearance Studio panel supports 11 profile types, scoped character overrides, draft revisions, prompt preview, explicit staging activation and restore-baseline. The active pointer starts at the approved baseline. The candidate is wired to queued chat and opt-in spontaneous photos when the owner explicitly activates a revision. The scope excludes the older synchronous and daily entry points and live multi-character renders. Rooms/group composition and broader character-state wiring remain separate follow-up work. Group profile templates are available for that integration.

The database migration is additive and the restore operation resets the active pointer to null. There are no production changes.

## Validation and price

Offline tests cover 12 synthetic character/apparel combinations, camera and scope conflict handling, per-character override priority, pinned model settings and schema rejection. Live dry-run fixtures use only synthetic scenes and can be called by the Canadian staging scheduler. They spend bounded Grok planning usage and use a read-only Replicate model-schema request. The approved configuration is unchanged during verification.

The owner authorized a $17 staging cap. The live ledger showed $0.2002401875 available at the old $10 cap, before updating it to $17. Photo admission still uses $0.25 per render. Replicate’s model pages list single NVIDIA H100 hardware for Erika, Bella and Mia. The provider lists H100 at $0.001525 per second. These model pages display Public. The separate public FLUX Dev output rate is not the rate used to estimate these custom pinned artifacts. Per-run invoices remain separate from the app's reservation ledger. [Replicate pricing](https://replicate.com/pricing).

### Verified dry runs

All 12 live Grok previews succeeded across Erika, Bella and Mia and the four synthetic apparel scenes. The approved Replicate version and all non-prompt input fields matched between baseline and candidate for all 12. No stale fixture wardrobe survived into the candidate prompt. No prediction was submitted. Grok planning settled $0.0069778. The approved baseline remains active.

The candidate has a paired Studio preview, and activation validates every profile against all three pinned Replicate schemas before changing the active pointer.

## Controlled render results

Six same-seed pairs compared front-facing navy one-piece swimwear and rear-facing non-explicit lingerie on each approved identity. Within each pair the prompt was the only changed Replicate input. Everyday iPhone v2, seed 62741, LoRA 1.0, guidance 3.5, 28 steps, 9:16 and the approved model configuration were held fixed. Replicate returned 12 distinct successful predictions. All originals decoded as 768 × 1344 and were visually reviewed.

| Identity | Front swimwear | Rear lingerie |
| --- | --- | --- |
| Erika | Both showed the requested color, front pose and pool setting. Both clipped part of the feet. No clear new facial detail. | Both kept the rear pose and matching navy two-piece. The candidate retained similar proportions and the same neutral interior. |
| Bella | Both used a long-sleeved navy suit, the pool deck and full-body front framing. Face and proportions looked similar across the pair. | Both showed an opaque navy two-piece and rear pose. The background stayed consistent. |
| Mia | Both showed a sleeveless navy suit and pool deck. The camera position and amount of visible floor varied, and neither produced reliable head-to-toe framing with spare floor. | The candidate gave visibly more opaque bottoms than the baseline. Both retained the rear pose and similar interior. |

The studied full-length inputs already asked for the head, both feet and visible ground. Clipped feet on those originals therefore remained after explicit prompt construction. The small paired study supports retaining the wardrobe and pose precedence and refining camera distance in a future draft. It does not establish better facial fidelity, cross-seed consistency, or the cause of all earlier generation failures. Rear views do not support facial comparison.

### Bella front swimwear settings

The same candidate prompt, pin and seed were reused with one input changed per render. All four predictions succeeded and the stored originals were visually reviewed.

| Changed input | Original pixels | Replicate prediction time | Observed result |
| --- | --- | --- | --- |
| Candidate reference | 768 × 1344 | 7.926 s | Long sleeves, visible feet and stable face in this comparison |
| LoRA 0.90 | 768 × 1344 | 7.982 s | Small face and stance differences, no clear gain |
| Guidance 3.0 | 768 × 1344 | 8.001 s | Similar face, garment and framing |
| 32 steps | 768 × 1344 | 8.496 s | Similar face, garment and framing |
| 0.25 MP | 384 × 672 | 2.789 s | Lower face detail, sleeveless suit, shifted background and more floor |

Keep the approved inference configuration. The sample is one seed and one Bella fixture for parameter comparisons. It cannot support global tuning for all three identities. See **Appearance Studio → Photography diagnostics → Photography engine study** for private originals, prediction IDs, exact submitted prompts and parameters. The study has no rows in the ordinary gallery or chats.

### November 30 Pacific ledger

The 16 controlled renders held $4.00. Replicate reported 127.500 seconds in total, an estimated $0.19444 at the listed H100 rate before invoice reconciliation. Grok settled $0.0069778 for the dry run. The authoritative staging ledger shows $17.00 cap, $0.16167355 settled text, $0.0150640625 unsettled text, $13.63 flat cap accounting entries, and $3.1932623875 available. Flat entries include completed photos and do not establish invoice spend. No entries were released.

## Staging Replicate detail preset

Ordinary staging photos use 1 MP PNG, 36 steps, BF16, guidance 2.2 and a character-specific detail adapter. All three default to https://huggingface.co/shahtab/FLUXNSFWunlock/resolve/main/aidmaNSFWunlock-FLUX-V0.2.safetensors at scale 0.85 with the adapter trigger aidmaNSWFunlock. Set REPLICATE_DETAIL_EXTRA_LORA_MIA and REPLICATE_DETAIL_EXTRA_LORA_MIA_SCALE on the worker and preview server to override Mia; substitute ERIKA or BELLA for the other slots. Global fallbacks are REPLICATE_DETAIL_EXTRA_LORA and REPLICATE_DETAIL_EXTRA_LORA_SCALE. A global URL alone retains the legacy scale of 0.55. Folded views use 3:4, other views 9:16. The four mechanical poses use identity strength 0.80, others 0.85. Assessment and comparison inputs retain their saved settings.
