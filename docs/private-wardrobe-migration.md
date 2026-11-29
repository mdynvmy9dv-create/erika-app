# Private wardrobe cutover

Apply the wardrobe schema migrations to the approved target before transferring
data. Use a trusted server process with independent database credentials for
staging and the destination. Transfer the single catalog JSON value from
`public.erika_closet` directly over TLS. The catalog contains owner edits,
garments, outfits, favorites, approval state and learned preferences. Keep the
destination current outfit separate because it represents the destination's
timeline. Historical snapshots can be exported separately; preserve timestamps
and use a separate archival target if revision numbers would collide.

Confirm the destination contains no wardrobe, or back it up and obtain an
explicit merge decision. Insert with conflict protection and verify item and
outfit counts and a canonical JSON checksum on both sides. Check anonymous
roles still have no table access. Reference photographs stay in their existing
private storage. Never add an export, photograph, token or checksum to GitHub.
