# Staging stabilization checkpoint

Previous stable preview: `493c3eb61e55e7043fc781e6168adf7b204f4f3d`.
Use Vercel Preview branch `dev/erika-2` and the matching `erika-life` Edge revision for rollback. Keep the additive database migrations and settled usage entries. Previous model routes, photo styles, and approved identities have their own retained revisions.

## Incident

The reported failures occurred on an earlier Vercel Preview at approximately 2:03 p.m. Pacific. The previous flat reservations filled the one-dollar staging cap. The first Erika request was admitted and had no saved reply. The Vercel event log does not retain its model response or a definitive reason for the failed reply. Erika’s next request and the claimed Bella and Mia turns have no reservation, consistent with the exhausted allowance. The app displayed the same generic error for distinct conditions.

The current worker uses token-based Grok admission and exact settlement when usage is returned. Failure events record a route and bounded reason, without storing prompt text in diagnostics. Existing unresolved holds are carried forward unless there is a matching usage receipt. Never clear a reservation solely because a request timed out or storage failed.

## Erika comparison prepared for approval

Use the approved Erika V2 model, 1.0 LoRA, 3.5 guidance, 28 steps, 9:16, one output, and seed 62741 for both previews. Keep model defaults and the safety checker enabled.

- Scene: doorway of her Portland apartment, cloudy afternoon, soft window light.
- Outfit: white tank top, light-blue jeans, everyday sneakers.
- Camera: front camera, arm’s length, waist-up, recording phone out of frame.
- Compare Everyday iPhone v1 and v2 in Appearance Studio with these identical inputs. Request two renders only after owner approval and at least $0.50 of headroom under the existing monthly allowance.

## Remaining sequence

1. Verify new sends and saved replies in the owner-authenticated Vercel app for Erika, Bella, Mia, and the group. Verify a saved failed-reply state and repeat-safe recovery.
2. Verify the physical iPhone layout with the keyboard and the complete text-to-voice-to-text journey. Test private gallery viewing with existing photos.
3. Follow through on a live calendar commitment and verify a staging backup restore into an isolated destination.
4. Resume reactions, quoted replies, attachments, recipient receipts, and the offline outbox after messaging and photo delivery acceptance. Push stays deferred.
