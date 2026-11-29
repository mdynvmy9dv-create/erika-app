-- Messaging uses the authenticated server gateway and service role. Keep row
-- security enabled and remove dormant direct client grants as defense in depth.
revoke all on table public.messages from public, anon, authenticated;
