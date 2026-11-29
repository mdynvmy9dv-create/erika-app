create table public.erika_delivery_settings (
  id integer primary key check (id = 1),
  proactive boolean not null default true,
  photos boolean not null default false,
  photo_reservation_cents integer not null default 25 check (photo_reservation_cents between 1 and 500),
  monthly_budget_cents integer not null default 100 check (monthly_budget_cents between 0 and 5000)
);
create table public.erika_usage_reservations (
  month date not null,
  event_key text not null,
  cents integer not null check(cents > 0),
  primary key(month,event_key)
);
create table public.erika_daily_delivery (
  day date primary key,
  push_claimed boolean not null default false,
  photo_status text not null default 'none' check(photo_status in ('none','starting','pending','saving','done','failed')),
  prediction_id text
);
create table public.erika_push_devices (
  endpoint text primary key,
  subscription jsonb not null
);
create table public.erika_imported_memories (
  fingerprint text primary key,
  memory text not null check(length(memory) between 1 and 4000),
  created_at timestamptz not null default now()
);
create unique index messages_erika_source_id on public.messages ((metadata->>'erika_source_id'))
  where metadata->>'erika_source_id' is not null;
alter table public.erika_delivery_settings enable row level security;
alter table public.erika_usage_reservations enable row level security;
alter table public.erika_daily_delivery enable row level security;
alter table public.erika_push_devices enable row level security;
alter table public.erika_imported_memories enable row level security;
revoke all on public.erika_delivery_settings, public.erika_usage_reservations, public.erika_daily_delivery, public.erika_push_devices, public.erika_imported_memories from public, anon, authenticated;
grant select,insert,update on public.erika_delivery_settings, public.erika_usage_reservations, public.erika_daily_delivery, public.erika_push_devices, public.erika_imported_memories to service_role;
grant delete on public.erika_push_devices to service_role;
insert into public.erika_delivery_settings(id) values (1);

create function public.erika_reserve_budget(event_id text, amount integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  period date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
  cap integer;
  used bigint;
begin
  if amount is null or amount < 1 or event_id is null or length(event_id) > 128 then return false; end if;
  perform pg_advisory_xact_lock(842102);
  select monthly_budget_cents into cap from public.erika_delivery_settings where id=1;
  select coalesce(sum(cents),0) into used from public.erika_usage_reservations where month=period;
  if cap is null or used + amount > cap then return false; end if;
  insert into public.erika_usage_reservations(month,event_key,cents) values(period,event_id,amount)
    on conflict do nothing;
  return found;
end;
$$;
create function public.erika_append_message(body text, media text, sent_at timestamptz, import_key text, message_role text, origin text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.messages(role,type,text,image,created_at,source,conversation_id,metadata)
  values(message_role,case when media is null then 'text' else 'image' end,body,media,sent_at,origin,'main',jsonb_build_object('erika_source_id',import_key))
  on conflict ((metadata->>'erika_source_id')) where metadata->>'erika_source_id' is not null do nothing;
  return found;
end;
$$;
revoke all on function public.erika_reserve_budget(text,integer), public.erika_append_message(text,text,timestamptz,text,text,text) from public, anon, authenticated;
grant execute on function public.erika_reserve_budget(text,integer), public.erika_append_message(text,text,timestamptz,text,text,text) to service_role;
create function public.erika_delivery_secrets()
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name,decrypted_secret),'{}'::jsonb)
  from vault.decrypted_secrets where name in ('erika_push_public','erika_push_private');
$$;
revoke all on function public.erika_delivery_secrets() from public, anon, authenticated;
grant execute on function public.erika_delivery_secrets() to service_role;
