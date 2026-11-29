# Staging feature register

The five verification columns are independent. A fixture or simulated schedule is not a physical-device or live-provider result. Photo generation tests use mocks unless an owner separately authorizes a paid render. Baseline preview is c57bc4a.

| Feature | Implemented | Automated tests | Integration tests | Live authenticated staging | Physical iPhone |
| --- | --- | --- | --- | --- | --- |
| Text routes and provider rollback | Route selection and history, staging-only key and fixture review | Router and fixture paths | Existing app allowance and routing guards | Verify the four active rows and both runtime probes after deployment | Conversation quality still needs acceptance |
| Familiar text and group participation | Persona style, limited second responder, deliberate silence | Yes | Queue and silence fixtures | Evaluate within the current allowance | Pending |
| Private photo requests | Approved Replicate models, queued delivery and same-request retry | Yes | Fake provider success and failures across all three | Staging database retry constraints verified. No paid live success test | Pending |
| Cross-provider scene and context | Shared Erika scene for text, voice and photo, shared Bella/Mia scene for text and photo | Yes | Four-week projection of schedule boundaries | Data source parity only. No complete live voice-to-text session verified | Pending |
| Responsive chat and gallery | Recent-page cache, lazy history, thumbnails, image-only library query | Yes | Previous phone-width Chromium mocks and authenticated API fixtures | Preview deployment exists. Live handheld latency unmeasured | Signal-style UI accepted previously. Current performance retest pending |
| Inbox and mute | Server state, monotonic read cursor, notification routing | Yes | Browser fixtures | Transactional staging verification | Push pending until a device registers and receives it while closed |
| Commitments | Quoted plan evidence, scoped entries, lifecycle worker | Yes | 2 PM hike fixture and committed-event transition fixture | Repository transaction checked previously. No live chat-to-completed-event claim | Pending |
| Jobs and incident triage | Owner provider/allowance summary and unresolved text/photo states | Build coverage | Bounded authenticated reads | Verify owner view after deploy | Pending |
| Character portraits | Erika and Bella approved art mapped. Mia falls back to an initial | Partial | Existing private photo viewer | Mia archive audit required before selecting a portrait | Pending |
| Spontaneous Bella/Mia photos, reactions, quoted replies, attachments, recipient receipts | Outstanding | — | — | — | — |

## State ownership and remaining contradictions

- **Identity.** Erika has an owner-editable persistent profile. Bella and Mia use versioned application profiles, and each approved appearance uses its own separately stored Replicate identity. Model-switch history is append-only.
- **Scene.** Erika's persisted wardrobe controls clothes. The schedule controls location/activity, independently of garment selection. Explicit photo directions override defaults for that request. Bella and Mia now resolve time-of-day activities and location consistently across text and photo, but their wardrobe outfits remain routine templates and lack persisted change history. Their home environment has a stable fallback and should remain owner-editable through an established location record when persisted.
- **Knowledge and commitments.** Character memories and scoped world records have separate responsibilities. The same underlying stores feed text and voice. A proposed or confirmed event is not evidence that Alex attended. There is no unified cross-character transition graph for mood, friendships, goals, possessions, or commitments.
- **Recovery.** Text and photo jobs persist across requests. Claiming and reservations guard duplicates. An uncertain provider submission stays failed instead of being automatically charged again. Owner diagnostics surface state and photo recovery options. An offline unsent outbox and persistent text-failure remediation are still missing.
- **Data protection.** Owner routes gate private messages and media. Staging worker probes use the existing scheduler authentication and fixed fixtures. No service secret or private conversation goes into the evaluation fixtures. A backup restoration drill and physical notification-privacy verification remain open.
