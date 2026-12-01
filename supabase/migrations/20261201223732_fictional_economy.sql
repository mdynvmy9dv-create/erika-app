-- Isolated simulation amounts in integer cents. These tables never use provider budget accounts.
create table public.erika_fictional_accounts (
  character_id text primary key check (character_id in ('erika','bella','mia')),
  balance_cents integer not null check (balance_cents between 0 and 100000000),
  monthly_limit_cents integer not null check (monthly_limit_cents between 0 and 10000000)
);

create table public.erika_fictional_costs (
  source_type text not null check (source_type in ('world','room')),
  source_id uuid not null,
  character_id text not null references public.erika_fictional_accounts,
  amount_cents integer not null check (amount_cents between 0 and 10000000),
  category text not null check (category in ('activity','hangout','gift')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (source_type,source_id,character_id)
);

create table public.erika_fictional_transactions (
  entry_id uuid primary key,
  character_id text not null references public.erika_fictional_accounts,
  kind text not null check (kind in ('opening','allowance','expense')),
  delta_cents integer not null check (delta_cents<>0),
  source_type text,
  source_id uuid,
  category text check (category in ('activity','hangout','gift')),
  evidence_room_id uuid references public.erika_room_sessions(id),
  posted_at timestamptz not null default clock_timestamp(),
  check ((kind='expense' and delta_cents<0 and source_type in ('world','room') and source_type is not null
      and source_id is not null and category is not null and evidence_room_id is not null)
    or (kind in ('opening','allowance') and delta_cents>0 and source_type is null
      and source_id is null and category is null and evidence_room_id is null))
);
create unique index erika_fictional_one_source_debit
  on public.erika_fictional_transactions(character_id,source_type,source_id) where kind='expense';
create unique index erika_fictional_one_room_debit
  on public.erika_fictional_transactions(character_id,evidence_room_id) where kind='expense';
create index erika_fictional_monthly_spend
  on public.erika_fictional_transactions(character_id,posted_at) include(delta_cents) where kind='expense';

insert into public.erika_fictional_accounts values ('erika',35000,20000),('bella',55000,30000),('mia',14000,10000);
insert into public.erika_fictional_transactions(entry_id,character_id,kind,delta_cents)
select gen_random_uuid(),character_id,'opening',balance_cents from public.erika_fictional_accounts;

alter table public.erika_fictional_accounts enable row level security;
alter table public.erika_fictional_costs enable row level security;
alter table public.erika_fictional_transactions enable row level security;
revoke all on public.erika_fictional_accounts,public.erika_fictional_costs,public.erika_fictional_transactions
  from public,anon,authenticated,service_role;
grant select,update on public.erika_fictional_accounts to service_role;
grant select,insert,update on public.erika_fictional_costs to service_role;
grant select,insert on public.erika_fictional_transactions to service_role;

-- Resolve attendance from the latest authoritative revision, with a closed Room as its evidence.
create function public.erika_fictional_source(
  person text,origin text,source_key uuid
) returns table(eligible boolean,evidence uuid) language sql stable security invoker set search_path='' as $$
  with world as (
    select * from public.erika_world_revisions where id=source_key and origin='world' order by revision desc limit 1
  )
  select case origin when 'room' then exists (
      select 1 from public.erika_room_sessions r where r.id=source_key and person=any(r.participants)
    ) when 'world' then exists (
      select 1 from world w where w.kind in ('event','activity') and w.state not in ('canceled','missed')
        and person=any(w.participants) and person=any(w.audience)
    ) else false end,
    case origin when 'room' then (
      select r.id from public.erika_room_sessions r where r.id=source_key and r.ended_at is not null
        and r.ended_at<=now() and person=any(r.participants)
    ) when 'world' then (
      select r.id from world w join public.erika_room_sessions r on
        (w.source='Completed room session:'||r.id or lower(trim(r.activity))=lower(trim(w.title)))
        and r.started_at>=w.starts_at and r.started_at<w.ends_at and person=any(r.participants)
      where w.kind in ('activity','event') and w.state='completed' and person=any(w.participants) and person=any(w.audience)
        and r.ended_at is not null and r.ended_at<=now()
      order by r.started_at desc,r.id limit 1
    ) end;
$$;

create function public.erika_fictional_available(person text,window_at timestamptz)
returns integer language sql stable security invoker set search_path='' as $$
  with month as (
    select date_trunc('month',window_at at time zone 'America/Los_Angeles') as start_local
  )
  select greatest(0,least(a.balance_cents,a.monthly_limit_cents-coalesce((
    select -sum(delta_cents) from public.erika_fictional_transactions
    where character_id=person and kind='expense'
      and posted_at>=month.start_local at time zone 'America/Los_Angeles'
      and posted_at<(month.start_local+interval '1 month') at time zone 'America/Los_Angeles'
  ),0)))::integer from public.erika_fictional_accounts a cross join month where a.character_id=person;
$$;

create function public.erika_fictional_affordability(person text,plan_id uuid,starts timestamptz)
returns text language sql stable security invoker set search_path='' as $$
  select coalesce((
    select case when q.amount_cents<=public.erika_fictional_available(person,greatest(now(),starts))
      then 'affordable' else 'unaffordable' end
    from public.erika_fictional_costs q
    where q.source_type='world' and q.source_id=plan_id and q.character_id=person
      and (select eligible from public.erika_fictional_source(person,'world',plan_id))
  ),'unknown');
$$;

create function public.erika_fictional_spending_signal(person text)
returns text language sql stable security invoker set search_path='' as $$
  select case when available is null then null when available<2000 then 'tight' else 'available' end
    from (select public.erika_fictional_available(person,now()) available) s;
$$;

create function public.erika_set_fictional_cost(person text,origin text,source_key uuid,cents integer,purpose text)
returns text language plpgsql security invoker set search_path='' as $$
begin
  if cents is null or cents not between 0 and 10000000 or purpose is null or purpose not in ('activity','hangout','gift') then
    return 'invalid';
  end if;
  perform 1 from public.erika_fictional_accounts where character_id=person for update;
  if not found then return 'invalid'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(source_key::text)::bigint);
  if not (select eligible from public.erika_fictional_source(person,origin,source_key)) then return 'unverified'; end if;
  if exists (select 1 from public.erika_fictional_transactions where character_id=person and source_type=origin and source_id=source_key)
    then return 'settled'; end if;
  insert into public.erika_fictional_costs(source_type,source_id,character_id,amount_cents,category)
    values(origin,source_key,person,cents,purpose)
    on conflict (source_type,source_id,character_id) do update set
      amount_cents=excluded.amount_cents,category=excluded.category,updated_at=clock_timestamp();
  return 'saved';
end;
$$;

create function public.erika_post_fictional_entry(
  attempt uuid,person text,entry_kind text,cents integer,origin text default null,source_key uuid default null,purpose text default null
) returns text language plpgsql security invoker set search_path='' as $$
declare
  account public.erika_fictional_accounts%rowtype;
  prior public.erika_fictional_transactions%rowtype;
  quote public.erika_fictional_costs%rowtype;
  room_evidence uuid;
  delta integer;
  posted_time timestamptz;
begin
  if attempt is null or cents is null or cents not between 1 and 10000000 or entry_kind is null or entry_kind not in ('allowance','expense')
     or (entry_kind='expense' and (origin is null or origin not in ('world','room') or source_key is null
       or purpose is null or purpose not in ('activity','hangout','gift')))
     or (entry_kind='allowance' and (origin is not null or source_key is not null or purpose is not null)) then return 'invalid'; end if;
  select * into account from public.erika_fictional_accounts where character_id=person for update;
  if not found then return 'invalid'; end if;
  delta:=case when entry_kind='expense' then -cents else cents end;
  select * into prior from public.erika_fictional_transactions where entry_id=attempt;
  if found then
    return case when prior.character_id=person and prior.kind=entry_kind and prior.delta_cents=delta
      and prior.category is not distinct from purpose and prior.source_type is not distinct from origin and prior.source_id is not distinct from source_key
      then 'already_posted' else 'conflict' end;
  end if;
  if entry_kind='expense' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(source_key::text)::bigint);
    select evidence into room_evidence from public.erika_fictional_source(person,origin,source_key) where eligible;
    if room_evidence is null then return 'unverified'; end if;
    select * into prior from public.erika_fictional_transactions t where t.character_id=person and t.kind='expense' and
        ((t.source_type=origin and t.source_id=source_key) or t.evidence_room_id=room_evidence) limit 1;
    if found then
      return case when prior.source_type=origin and prior.source_id=source_key and prior.delta_cents=delta and prior.category=purpose
        then 'already_posted' else 'settled' end;
    end if;
    select * into quote from public.erika_fictional_costs
      where source_type=origin and source_id=source_key and character_id=person;
    if not found or quote.amount_cents<>cents or quote.category<>purpose then return 'estimate_changed'; end if;
    posted_time:=clock_timestamp();
    if cents>public.erika_fictional_available(person,posted_time) then return 'unaffordable'; end if;
  elsif account.balance_cents+cents>100000000 then return 'invalid';
  end if;
  insert into public.erika_fictional_transactions(entry_id,character_id,kind,delta_cents,source_type,source_id,category,evidence_room_id,posted_at)
    values(attempt,person,entry_kind,delta,origin,source_key,quote.category,room_evidence,coalesce(posted_time,clock_timestamp()))
    on conflict (entry_id) do nothing;
  if not found then return 'conflict'; end if;
  update public.erika_fictional_accounts set balance_cents=balance_cents+delta where character_id=person;
  return 'posted';
end;
$$;

revoke all on function public.erika_fictional_source(text,text,uuid),public.erika_fictional_available(text,timestamptz),
  public.erika_fictional_affordability(text,uuid,timestamptz),public.erika_fictional_spending_signal(text),
  public.erika_set_fictional_cost(text,text,uuid,integer,text),
  public.erika_post_fictional_entry(uuid,text,text,integer,text,uuid,text) from public,anon,authenticated;
grant execute on function public.erika_fictional_source(text,text,uuid),public.erika_fictional_available(text,timestamptz),
  public.erika_fictional_affordability(text,uuid,timestamptz),public.erika_fictional_spending_signal(text),
  public.erika_set_fictional_cost(text,text,uuid,integer,text),
  public.erika_post_fictional_entry(uuid,text,text,integer,text,uuid,text) to service_role;
