alter table public.erika_social_turns add column failure_code text
  check(failure_code in ('budget_or_duplicate','context_limit','invalid_output','reply_failed'));
