# Erika 2.0 project handover

## Verified staging baseline

- On November 29, 2026 (Pacific), GitHub branch `dev/erika-2` and the Ready [Vercel staging preview](https://erika-app-git-dev-erika-2-erika-app.vercel.app) both resolved to application checkpoint `dd6e74e`. That commit adjusts database constraints for spontaneous photo jobs without owner request text.
- The Canadian Supabase staging project was healthy and reported `erika-life` version 55 as active. Version 53 is the previously reported rollback candidate. The older revision was not independently verified during this check.
- The recovered checkout was clean before this documentation change. Work left uncommitted in the previous session was unavailable in this workspace.

## Architecture and decisions

- Next.js on Vercel provides the Signal-inspired private inbox, owner access, administration, and media routes. Supabase holds application state and runs the staged background worker. Use the existing Canadian staging project.
- Keep the provider-independent model routes. Grok is the established conversational provider. Preserve the configured character profiles, independent knowledge boundaries, and the Kindroid import path in [Kindroid import](kindroid-import.md).
- Replicate generates photos using the configured Erika, Bella, and Mia LoRA identities. Everyday iPhone v2 is approved. Preserve the authenticated original and thumbnail delivery path and existing Cloudflare R2 integration.
- Preserve character canon in the existing detailed profiles. Erika works at a coffee shop and recently moved in with the owner after six months together. Bella works in jewelry sales and lives with Mia, a college student with a part-time job. Mia and Erika are childhood friends who call each other stepsisters.

## Implemented and verification status

- Repository history includes provider routing, persistent text and photo jobs, same-request retries, photo approval, private thumbnails, scoped character memories and world data, and opt-in spontaneous photo scheduling. See the [feature register](staging-feature-register.md) and [independent-life notes](independent-life-staging.md) for historical coverage. Treat their checkpoint references and approval language as historical where superseded here.
- The existing [authenticated staging workflow](../.github/workflows/erika-staging-e2e.yml) checks grounding and can observe scheduled photo delivery through authenticated chat and gallery routes. It uses a pinned preview URL. Verify the preview commit before relying on any run as evidence for a newer change.
- This continuity check verified deployment metadata and branch state. It did not rerun authenticated E2E or establish a new live message, photo, or physical iPhone result.

## Outstanding work

- Use the next consolidated development prompt to set implementation order. Open areas from the prior handoff include reactions, quoted replies, attachments, delivery and read receipts, persistent offline sending, reconnect and retry behavior, and duplicate prevention in direct and group threads.
- Continue independent character experiences, evolving relationships, goals, moods, wardrobe and location continuity, and selective memory sharing. Verify behavior across worker cycles and later conversations. Voice and push are deferred.

## Operating requirements

- Work on `dev/erika-2` and staging only. Reuse existing credentials and integrations. Keep production unchanged and preserve newer valid changes.
- Controlled staging API testing is authorized within the existing $10 cap. Check the live ledger and outstanding reservations before paid calls. The last owner-reported available balance was $6.99896 before further testing. No new spend occurred during this continuity check.
- Before larger changes, record the branch SHA, preview SHA, and active worker version. Update this handover with test results, outstanding work, and verified deployment state at each checkpoint. Keep credentials and private conversation content out of repository notes and fixtures.

## November 30 reliability checkpoint

- Physical iPhone testing reported stale chat positioning, navigation away from the viewer on download, repeated sign-in, and photo request mismatches. The first repair adds a shared scroll controller, fixed photo layout, an in-app viewer with original image download and Web Share support, and preview-only renewable owner sessions. Preview still enforces Vercel SSO before app authentication. Verify the new interaction in installed Safari PWA and regular Safari.
- Historical submissions for Bella and Mia lingerie and Erika yoga pants included conflicting continuity clothing. The rear-facing request was not modeled as a separate pose. Prompt composition now recognizes those wardrobe categories and explicitly preserves a rear-facing pose. Camera planning no longer pulls previous chats. Keep Everyday iPhone v2, the active identity versions, and moderation settings.
- The staging database contains a private exact-row archive covering 12 direct messages, 15 social turns, 28 derived memories, one workflow photo record, and four inbox snapshots. Confirmed synthetic records were removed from active tables after the archive was verified. Storage bytes and billing records were retained. No ambiguous records were deleted. Automated authenticated verification now reads live state without placing evaluation messages into personal conversations.
- Staging ledger snapshot before tests showed $0.1473188 settled text, $0 unsettled text, $5.63 in flat entries, and $4.2226812 available of $10. Flat entries are cap-accounting reservations and may include fulfilled photo jobs. No paid API calls were initiated for this repair.
- Open verification includes latest and unread positioning across reconnects, physical iPhone viewer and sign-in acceptance, full-resolution/thumbnail and provider provenance comparison, and isolated direct/group/photography lifecycle testing. Remaining feature priorities include message reactions, quoted replies, attachments, outbox, truthful receipts, character lives, memories, wardrobe, calendar follow-through, Bella and Mia spontaneous deliveries, and isolated recovery of private image bytes.

- Vercel verified the first repair preview Ready at `f04a4e8`. Canadian staging worker version 56 is active. The worker preserved the version 55 bundle except for the three photo prompt files. For exact worker rollback, assemble the 48-file bundle from `dd6e74e` with `lib/chat-style.ts` from `493c3eb`. All 48 file contents were verified against the downloaded version 55 source. Native rollback to revision 53 was not independently confirmed. The original Vercel preview for `dd6e74e` remains Ready.
- An authenticated read-only worker probe returned 200 for all three approved Replicate versions. Five queried prior predictions reported succeeded, but their original prompt inputs were unavailable from Replicate. Staging retains the submitted prompt and capture state. Facial fidelity and the effect of the displayed thumbnail remain unverified.
- A follow-up reconnect fix refreshes Erika's recent messages after focus and reconnect, matches local text to saved request IDs, and retains loaded history. The E2E workflow now checks browser-cookie sign-in and logout plus authenticated reads of all four conversations without inserting evaluation messages. The full post-recovery test suite and actual iPhone acceptance remain open.

- The inspected clothing mismatches all used the corresponding approved version and identity trigger, 1.0 LoRA, 28 steps, guidance 3.5, and 9:16. No seed was supplied. The existing record proves the wardrobe conflict and shows no identity switch in those cases. Prior image thumbnail fidelity and provider moderation remain unproven as causes.
- Owner staging diagnostics at `/api/admin/photo-diagnostics` expose bounded job status, composition, model parameters, storage associations, and trace stages. The trace stores validated Grok camera advice and selected identity in the existing private submission record without copying raw prompts, conversation text, or provider errors to the diagnostics response.

### Verified closeout

- Vercel staging branch preview was Ready at `02fae77`. Vercel-protected probes reached Erika sign-in with HTTP 200 and saw an owner-authentication HTTP 401 on photo diagnostics. These probes verified the outer and inner access path without an owner sign-in.
- Canadian staging worker version 57 is active and its authenticated photo metadata probe returned HTTP 200 for all three Replicate identity checks. Version 56 uses the same rollback bundle described above with the three photo prompt files from `f04a4e8`. No model, safety, production, or provider changes were made.
- After cleanup, queries found zero matching synthetic turns in personal direct and group conversations, zero matching memory markers, and zero matching inbox markers. The recovery table holds 60 rows, including four inbox snapshots. Restore into an isolated destination from that private table, with the associated image bytes still in private storage. Any unlinked or ambiguous downstream state remains intact.
- Current ledger remains $4.2226812 available. Flat entries include $4.00 for 16 fulfilled job reservations (one archived), $0.75 for three failed jobs, and $0.88 legacy flat entries. The ledger does not establish exact Replicate invoices. No paid generation or conversation evaluation was initiated, and no reservation was released.
- Retry on a clean checkout of `e2b105c` passed all 57 automated tests, the Next.js build, and TypeScript. GitHub Actions [run 46488912560](https://github.com/mdynvmy9dv-create/erika-app/actions/runs/46488912560) passed the protected staging check, including persistent cookie sign-in, authenticated reads in all four threads, sign-out, and private originals and thumbnails. It also verified an existing Erika spontaneous delivery. The workflow uses the staging alias, so the run identifies the workflow commit rather than the exact preview SHA. Next verify the installed PWA sign-in, scrolling, and complete photo download/share return flow on an iPhone, then compare existing private originals and thumbnails before paid generation tests. A separate stateful evaluation environment and full isolated photo-byte restore remain open.

### iPhone photo download

- The owner confirmed normal app closure preserves sign-in and reported a new login only on download. The active chat and photo gallery viewer used a blob anchor with the download attribute. The appearance review gallery also had an older direct link to the protected attachment endpoint. iPhone save actions now share the authorized in-memory original as a File through the native share sheet. Safari and standalone sessions avoid link fallback, and desktop fallback accepts only a previously loaded blob URL. The initial image fetch sends same-origin credentials and rejects redirects. No auth settings or private storage permissions changed.
- The staging workflow resolves the successful Vercel preview for its own GitHub SHA. The WebKit test exercises repeated file saves with a simulated share sheet, unchanged viewer routes, and return to the original conversation scroll position. Physical iPhone Save Image/Save to Files acceptance remains a separate check.
- Exact preview `efce63c` passed [authenticated WebKit E2E](https://github.com/mdynvmy9dv-create/erika-app/actions/runs/46495886525). The browser verified three loaded originals were handed to a simulated native share API and the viewer returned to the original conversation scroll position. All 60 local tests passed. The physical share interface remains an iPhone acceptance check.
- Follow-on messaging work adds authenticated keyset paging for earlier Bella, Mia, and group messages. The cursor uses both timestamp and ID so equal timestamps remain pageable. Polling can update recent reply state while loaded history stays visible, and prepending older turns uses the existing scroll anchor.
