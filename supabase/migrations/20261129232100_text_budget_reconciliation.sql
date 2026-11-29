alter table public.erika_usage_reservations
  add column reserved_ticks bigint check (reserved_ticks > 0),
  add column billed_ticks bigint check (billed_ticks >= 0),
  add constraint text_usage_requires_reservation check (billed_ticks is null or reserved_ticks is not null);
create index erika_usage_reservations_event on public.erika_usage_reservations(event_key);

-- All amounts share the existing monthly cap and transaction lock. One cent is
-- 100 million provider ticks. Unknown or interrupted requests keep their hold.
create function public.erika_open_usage(event_id text, amount_ticks bigint, text_usage boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  period date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
  cap bigint;
  used bigint;
begin
  if amount_ticks is null or amount_ticks<1 or event_id is null or length(event_id)>128 then return false; end if;
  if text_usage and amount_ticks>300000000 then return false; end if;
  perform pg_advisory_xact_lock(842102);
  select monthly_budget_cents::bigint*100000000 into cap from public.erika_delivery_settings where id=1;
  select coalesce(sum(coalesce(billed_ticks,reserved_ticks,cents::bigint*100000000)),0) into used
    from public.erika_usage_reservations where month=period;
  if cap is null or used+amount_ticks>cap then return false; end if;
  if exists(select 1 from public.erika_usage_reservations where event_key=event_id) then return false; end if;
  insert into public.erika_usage_reservations(month,event_key,cents,reserved_ticks)
    values(period,event_id,ceil(amount_ticks/100000000.0)::integer,case when text_usage then amount_ticks end);
  return true;
end;
$$;
create or replace function public.erika_reserve_budget(event_id text, amount integer)
returns boolean language sql security invoker set search_path='' as $$
  select public.erika_open_usage(event_id,amount::bigint*100000000,false);
$$;
create function public.erika_reserve_text(event_id text, amount_ticks bigint)
returns boolean language sql security invoker set search_path='' as $$
  select public.erika_open_usage(event_id,amount_ticks,true);
$$;
create function public.erika_settle_text(event_id text, actual_ticks bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  if actual_ticks is null or actual_ticks<0 then return false; end if;
  perform pg_advisory_xact_lock(842102);
  update public.erika_usage_reservations set billed_ticks=actual_ticks
    where event_key=event_id and reserved_ticks is not null and billed_ticks is null;
  return found;
end;
$$;
revoke all on function public.erika_open_usage(text,bigint,boolean), public.erika_reserve_text(text,bigint),
  public.erika_settle_text(text,bigint) from public, anon, authenticated;
grant execute on function public.erika_open_usage(text,bigint,boolean), public.erika_reserve_text(text,bigint),
  public.erika_settle_text(text,bigint) to service_role;
