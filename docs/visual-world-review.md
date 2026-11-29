# Visual world staging review

## Controlled appearance tests

- Use the pinned Erika V2 and Bella candidate versions. Compare a neutral
  face portrait and a waist-up portrait in the same plain studio, with
  equivalent framing and light. Compare facial recognition before clothing.
- Repeat the portraits with each character on the opposite side of the frame,
  then try a daylight two-person photo. Assign a plain cream top to Erika
  and a slate-blue top to Bella. Reverse the positions in a second image
  to check that each identity stays with the person.
- Keep review images private and outside the chat timeline. Record versions,
  settings, seed and subject order. Owner approval for Bella follows review.
- A two-LoRA input is a compatibility lead. A successful prediction can
  still produce blended identities, repeated faces, or swapped subjects.
  If so, compare a masked, one-character-at-a-time editing workflow.
  Bella is a candidate, and Mia has a future configuration slot.

## Reference-image conditioning

The pinned Erika V2 schema exposes optional image, mask, prompt_strength,
extra_lora and extra_lora_scale inputs. Try a clean empty-room image first,
using the same generated view and seed with and without the image. Lower
denoising generally preserves more of the room and can also inhibit adding
a person. For a fixed composition, masking a person-sized foreground
region could give the model more freedom there. Verify both against the
current text-only baseline. Use synthetic empty-room references for the
first trial. Private reference images need a dedicated access and retention
path before provider submission.

## Requirement status

| Area | Current state | Remaining verification or development |
| --- | --- | --- |
| Visual environments | Versioned text records and owner editor for nine places. Requested and scheduled photos and chat read the environment. | Initial descriptions are seeded. Autonomous discovery, reference conditioning, new-place workflows, and visual repeatability need work. |
| Daily life | Schedule and wardrobe continuity, history, outfit preferences and forecast fallback. Two simulated Portland days and environment routing have automated coverage. | End-to-end multi-day tests spanning live messages, memories, photos, and actual contextual events. Fixed routine blocks still drive clothing. |
| Visual identity | Erika V2 remains active. Bella is isolated as a candidate. Mia awaits a model. | Controlled Bella comparison images, group identity isolation, appearance studio and owner sign-off. |
| Bella and Mia | Separate profiles, fixed routines and private shared exchanges. | Direct messaging, Alex group chat, per-character long-term memory, wardrobe, goals, photos and proactive delivery. |
| App experience | Private chat/photos, owner management and PWA foundation. | Contacts, group interface, appearance modes, richer read state and authenticated device tests. |
| Migration | Kindroid preview and repeat-safe import of prepared batches. | Final export, canon reconciliation, raw export conversion and cutover rehearsal. |
| Infrastructure | Private staging, budgeted scheduler, configurable text providers, separate model history. | Additional provider budgets and voice/image providers, fuller spending reconciliation, device push and voice check, and production approval. |

See [staging-requirements-audit.md](staging-requirements-audit.md) for
the earlier section-by-section application audit. No production work,
model training, or new service enrollment is part of this change.
