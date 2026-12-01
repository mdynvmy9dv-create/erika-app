create table public.erika_pay_profiles (
  character_id text primary key references public.erika_fictional_accounts,
  job_title text not null check (length(job_title) between 1 and 64),
  workplace text not null check (length(workplace) between 1 and 64),
  hourly_cents integer not null check (hourly_cents between 0 and 50000),
  extra_bps integer not null default 0 check (extra_bps between 0 and 3000),
  payday integer not null default 5 check (payday between 1 and 7)
);
insert into public.erika_pay_profiles values
 ('erika','Barista','Coffee shop',1850,1000,5),
 ('bella','Sales associate','Jewelry store',2200,500,5),
 ('mia','Part-time associate','Part-time job',1600,0,5);

create table public.erika_work_shifts (
  id uuid primary key,
  character_id text not null references public.erika_pay_profiles,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at and ends_at<=starts_at+interval '16 hours'),
  state text not null default 'scheduled' check (state in ('scheduled','completed','canceled','missed')),
  job_title text not null,
  workplace text not null,
  hourly_cents integer not null check (hourly_cents between 0 and 50000),
  extra_bps integer not null check (extra_bps between 0 and 3000),
  payday integer not null check (payday between 1 and 7),
  worked_minutes integer,
  earned_cents integer not null default 0,
  due_date date,
  paid_entry uuid references public.erika_fictional_transactions,
  check ((state='completed' and worked_minutes is not null and worked_minutes between 1 and 960 and earned_cents>=0 and due_date is not null)
    or (state<>'completed' and worked_minutes is null and earned_cents=0 and due_date is null and paid_entry is null))
);
create index erika_shift_window on public.erika_work_shifts(character_id,starts_at);
create index erika_shift_pay_queue on public.erika_work_shifts(character_id,due_date)
  where state='completed' and paid_entry is null;

create table public.erika_career_events (
  id uuid primary key,
  character_id text not null references public.erika_pay_profiles,
  kind text not null check (kind in ('promotion','role','bonus','adjustment')),
  occurred_at timestamptz not null default clock_timestamp(),
  previous_profile jsonb not null,
  updated_profile jsonb not null,
  delta_cents integer not null default 0,
  headline text not null,
  chat_line text not null,
  mentioned_at timestamptz
);
create index erika_career_recent on public.erika_career_events(character_id,occurred_at desc);

alter table public.erika_fictional_transactions drop constraint erika_fictional_transactions_kind_check;
alter table public.erika_fictional_transactions drop constraint erika_fictional_transactions_check;
alter table public.erika_fictional_transactions add column pay_date date;
alter table public.erika_fictional_transactions add constraint erika_fictional_transaction_shape check (
 (kind='expense' and delta_cents<0 and source_type is not null and source_type in ('world','room') and source_id is not null
   and category is not null and evidence_room_id is not null and pay_date is null)
 or (source_type is null and category is null and evidence_room_id is null and (
   (kind in ('opening','allowance') and delta_cents>0 and pay_date is null and source_id is null)
   or (kind='payday' and delta_cents>0 and pay_date is not null and source_id is null)
   or (kind='career_bonus' and delta_cents>0 and pay_date is null and source_id is not null)
   or (kind='career_adjustment' and pay_date is null and source_id is not null)
 )));
create unique index erika_fictional_weekly_pay on public.erika_fictional_transactions(character_id,pay_date) where kind='payday';
alter table public.erika_character_affect drop constraint erika_character_affect_source_type_check;
alter table public.erika_character_affect add constraint erika_character_affect_source_type_check
 check (source_type in ('direct_reply','social_reply','activity','career'));

alter table public.erika_pay_profiles enable row level security;
alter table public.erika_work_shifts enable row level security;
alter table public.erika_career_events enable row level security;
revoke all on public.erika_pay_profiles,public.erika_work_shifts,public.erika_career_events from public,anon,authenticated,service_role;
grant select,update on public.erika_pay_profiles to service_role;
grant select,insert,update on public.erika_work_shifts,public.erika_career_events to service_role;

create function public.erika_shift_earnings(minutes integer,rate integer,extra integer)
returns integer language sql immutable security invoker set search_path='' as $$
  select round(minutes::numeric*rate*(10000+extra)/600000)::integer;
$$;

create function public.erika_schedule_work_shift(shift_id uuid,person text,start_at timestamptz,end_at timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare p public.erika_pay_profiles%rowtype; prior public.erika_work_shifts%rowtype;
begin
  select * into p from public.erika_pay_profiles where character_id=person for update;
  if not found then return 'invalid'; end if;
  select * into prior from public.erika_work_shifts where id=shift_id;
  if found then return case when prior.character_id=person and prior.starts_at=start_at and prior.ends_at=end_at
    then 'already_recorded' else 'conflict' end; end if;
  if start_at is null or end_at is null or start_at<clock_timestamp() or end_at<=start_at or end_at>start_at+interval '16 hours'
    then return 'invalid'; end if;
  if exists(select 1 from public.erika_work_shifts s where s.character_id=person and s.state='scheduled'
    and s.starts_at<end_at and s.ends_at>start_at) then return 'overlap'; end if;
  insert into public.erika_work_shifts(id,character_id,starts_at,ends_at,job_title,workplace,hourly_cents,extra_bps,payday)
    values(shift_id,person,start_at,end_at,p.job_title,p.workplace,p.hourly_cents,p.extra_bps,p.payday)
    on conflict (id) do nothing;
  return case when found then 'saved' else 'conflict' end;
end;
$$;

create function public.erika_record_shift_outcome(shift_id uuid,outcome text,minutes integer default null)
returns text language plpgsql security invoker set search_path='' as $$
declare s public.erika_work_shifts%rowtype; person text; due date;
begin
  if outcome is null or outcome not in ('completed','canceled','missed')
     or (outcome='completed' and (minutes is null or minutes<=0))
     or (outcome<>'completed' and minutes is not null) then return 'invalid'; end if;
  select character_id into person from public.erika_work_shifts where id=shift_id;
  if not found then return 'invalid'; end if;
  perform 1 from public.erika_fictional_accounts where character_id=person for update;
  select * into s from public.erika_work_shifts where id=shift_id for update;
  if s.state=outcome and s.worked_minutes is not distinct from minutes then return 'already_recorded'; end if;
  if s.state<>'scheduled' then return 'conflict'; end if;
  if outcome<>'canceled' and s.ends_at>clock_timestamp() then return 'not_ended'; end if;
  if outcome='completed' and minutes>floor(extract(epoch from (s.ends_at-s.starts_at))/60) then return 'invalid'; end if;
  if outcome='completed' then
    due:=(s.ends_at at time zone 'America/Los_Angeles')::date;
    due:=due+1+((s.payday-extract(isodow from due+1)::integer+7)%7);
    while exists(select 1 from public.erika_fictional_transactions where character_id=person and kind='payday' and pay_date=due) loop
      due:=due+7;
    end loop;
  end if;
  update public.erika_work_shifts set state=outcome,worked_minutes=minutes,due_date=due,
    earned_cents=case when outcome='completed' then public.erika_shift_earnings(minutes,s.hourly_cents,s.extra_bps) else 0 end
    where id=shift_id;
  return 'saved';
end;
$$;

create function public.erika_settle_weekly_pay()
returns integer language plpgsql security invoker set search_path='' as $$
declare person text; due record; credit_id uuid; paid integer:=0; available integer;
  today date:=(clock_timestamp() at time zone 'America/Los_Angeles')::date;
begin
  for person in select distinct character_id from public.erika_work_shifts
    where state='completed' and paid_entry is null and earned_cents>0 and due_date<=today order by character_id
  loop
    select balance_cents into available from public.erika_fictional_accounts where character_id=person for update;
    for due in select due_date,sum(earned_cents)::integer as cents from public.erika_work_shifts
      where character_id=person and state='completed' and paid_entry is null and earned_cents>0
        and due_date<=today
      group by due_date order by due_date limit 12
    loop
      if available+due.cents>100000000 then exit; end if;
      insert into public.erika_fictional_transactions(entry_id,character_id,kind,delta_cents,pay_date)
        values(gen_random_uuid(),person,'payday',due.cents,due.due_date) returning entry_id into credit_id;
      update public.erika_work_shifts set paid_entry=credit_id where character_id=person and due_date=due.due_date
        and state='completed' and paid_entry is null;
      update public.erika_fictional_accounts set balance_cents=balance_cents+due.cents where character_id=person;
      available:=available+due.cents;
      paid:=paid+1;
    end loop;
  end loop;
  return paid;
end;
$$;

create function public.erika_record_career_event(event_id uuid,person text,action text,changes jsonb)
returns text language plpgsql security invoker set search_path='' as $$
declare p public.erika_pay_profiles%rowtype; n public.erika_pay_profiles%rowtype; previous public.erika_career_events%rowtype;
  cents integer:=0; balance integer; headline_text text; line_text text; reaction text; happened timestamptz:=clock_timestamp();
begin
  if action is null or action not in ('promotion','role','bonus','adjustment') then return 'invalid'; end if;
  select balance_cents into balance from public.erika_fictional_accounts where character_id=person for update;
  if not found then return 'invalid'; end if;
  select * into p from public.erika_pay_profiles where character_id=person for update;
  n:=p;
  if action in ('promotion','role') then
    n.job_title:=trim(changes->>'job_title'); n.workplace:=trim(changes->>'workplace');
    n.hourly_cents:=(changes->>'hourly_cents')::integer; n.extra_bps:=(changes->>'extra_bps')::integer;
    n.payday:=(changes->>'payday')::integer;
    if n.job_title is null or n.job_title !~ '^[[:alnum:] &/.,()-]{1,64}$'
      or n.workplace is null or n.workplace !~ '^[[:alnum:] &/.,()-]{1,64}$'
      or n.hourly_cents is null or n.hourly_cents not between 0 and 50000
      or n.extra_bps is null or n.extra_bps not between 0 and 3000 or n.payday is null or n.payday not between 1 and 7
      then return 'invalid'; end if;
  else
    cents:=(changes->>'delta_cents')::integer;
    if cents is null or cents=0 or abs(cents::bigint)>100000 or (action='bonus' and cents<0) then return 'invalid'; end if;
  end if;
  select * into previous from public.erika_career_events where id=event_id;
  if found then
    return case when previous.character_id=person and previous.kind=action and previous.delta_cents=cents
      and (action in ('bonus','adjustment') or previous.updated_profile=to_jsonb(n)) then 'already_recorded' else 'conflict' end;
  end if;
  if balance+cents not between 0 and 100000000 then return 'invalid'; end if;
  if action='role' and to_jsonb(n)=to_jsonb(p) then return 'unchanged'; end if;
  headline_text:=case action when 'promotion' then 'Promotion to '||n.job_title when 'role' then
    case when n.hourly_cents>p.hourly_cents then 'Hourly raise' when n.hourly_cents<p.hourly_cents then 'Hourly rate reduced' else 'Work profile updated' end
    when 'bonus' then 'Work bonus' else 'Work pay adjustment' end;
  line_text:=case action when 'promotion' then 'I got promoted to '||n.job_title||'!'
    when 'role' then case when n.hourly_cents>p.hourly_cents then 'I got an hourly raise at work!'
      when n.hourly_cents<p.hourly_cents then 'My hourly rate at work went down.' else 'My work setup has changed.' end
    when 'bonus' then 'I got a bonus at work!'
    else case when cents>0 then 'I got a positive pay adjustment at work.' else 'There was a downward adjustment to my work pay.' end end;
  reaction:=case when n.hourly_cents<p.hourly_cents or cents<0 then 'concerned'
    when action='promotion' or n.hourly_cents>p.hourly_cents or cents>0 then 'relieved' else 'calm' end;
  insert into public.erika_career_events(id,character_id,kind,occurred_at,previous_profile,updated_profile,delta_cents,headline,chat_line)
    values(event_id,person,action,happened,to_jsonb(p),to_jsonb(n),cents,headline_text,line_text)
    on conflict (id) do nothing;
  if not found then return 'conflict'; end if;
  if cents<>0 then
    insert into public.erika_fictional_transactions(entry_id,character_id,kind,delta_cents,source_id)
      values(event_id,person,case action when 'bonus' then 'career_bonus' else 'career_adjustment' end,cents,event_id);
    update public.erika_fictional_accounts set balance_cents=balance_cents+cents where character_id=person;
  else
    update public.erika_pay_profiles set job_title=n.job_title,workplace=n.workplace,hourly_cents=n.hourly_cents,
      extra_bps=n.extra_bps,payday=n.payday where character_id=person;
    update public.erika_work_shifts set job_title=n.job_title,workplace=n.workplace,hourly_cents=n.hourly_cents,
      extra_bps=n.extra_bps,payday=n.payday where character_id=person and state='scheduled' and starts_at>happened;
  end if;
  insert into public.erika_character_affect(character_id,scope,source_type,source_key,emotion)
    values(person,'private','career',event_id::text,reaction);
  return 'saved';
end;
$$;

create function public.erika_recent_career_milestone(person text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('id',id,'line',chat_line) from public.erika_career_events
  where character_id=person and mentioned_at is null and occurred_at>=now()-interval '14 days'
  order by occurred_at desc,id desc limit 1;
$$;

create function public.erika_finish_direct_milestone(
 lease_key uuid,expected bigint,body text,outfit_text text,reaction text,coping_style text,milestone uuid
) returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.erika_career_events e where e.id=milestone and e.character_id='erika' and e.mentioned_at is null and e.occurred_at>=now()-interval '14 days'
    and strpos(body,e.chat_line)>0 for update;
  if not found then return false; end if;
  if not public.erika_finish_direct_continuity(lease_key,expected,body,outfit_text,reaction,coping_style) then return false; end if;
  update public.erika_career_events set mentioned_at=clock_timestamp() where id=milestone;
  return true;
end;
$$;

create function public.erika_finish_social_milestone(
 turn_id uuid,owned_lease timestamptz,expected bigint,body text,recollections jsonb,reaction text,coping_style text,milestone uuid
) returns setof public.erika_social_turns language plpgsql security invoker set search_path='' as $$
declare saved public.erika_social_turns%rowtype;
begin
  perform 1 from public.erika_career_events e join public.erika_social_turns t on t.thread=e.character_id and lower(t.speaker)=e.character_id
    where e.id=milestone and t.id=turn_id and e.mentioned_at is null and e.occurred_at>=now()-interval '14 days' and strpos(body,e.chat_line)>0 for update of e;
  if not found then return; end if;
  select * into saved from public.erika_finish_social_continuity(turn_id,owned_lease,expected,body,recollections,reaction,coping_style);
  if not found then return; end if;
  update public.erika_career_events set mentioned_at=clock_timestamp() where id=milestone;
  return next saved;
end;
$$;

create function public.erika_pay_overview()
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object(
    'pending_cents',coalesce(x.pending,0),'projected_cents',coalesce(x.projected,0),'next_due',x.next_due) order by p.character_id),'[]')
  from public.erika_pay_profiles p
  left join lateral (
    select sum(s.earned_cents) filter(where s.state='completed' and s.paid_entry is null) pending,
      sum(public.erika_shift_earnings(floor(extract(epoch from s.ends_at-s.starts_at)/60)::integer,s.hourly_cents,s.extra_bps))
        filter(where s.state='scheduled' and s.ends_at>now() and s.starts_at<now()+interval '7 days') projected,
      min(s.due_date) filter(where s.state='completed' and s.paid_entry is null and s.earned_cents>0) next_due
    from public.erika_work_shifts s
    where s.character_id=p.character_id and ((s.state='completed' and s.paid_entry is null) or
      (s.state='scheduled' and s.ends_at>now() and s.starts_at<now()+interval '7 days'))
  ) x on true;
$$;

create function public.erika_today_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
with today as (
 select date_trunc('day',now() at time zone 'America/Los_Angeles')::date as day
), bounds as (
 select day::timestamp at time zone 'America/Los_Angeles' as from_at,
        (day+1)::timestamp at time zone 'America/Los_Angeles' as until_at from today
)
select coalesce(jsonb_agg(jsonb_build_object(
 'character',p.character_id,
 'place',coalesce(room.place,location.title,case when p.character_id='erika' then (select location from public.erika_state where id=1) end),
 'activity',coalesce(room.activity,activity.title),
 'mood',mood.vibe,
 'shifts',shifts.items,
 'plans',plans.items,
 'milestone',milestone.headline,
 'recentPayday',payment.pay_date
) order by p.character_id),'[]')
from public.erika_pay_profiles p cross join bounds b
left join lateral (
 select v.name as place,r.activity from public.erika_room_sessions r
 left join public.erika_visual_environments v on v.id=r.environment_id
 where r.ended_at is null and r.started_at<=now() and p.character_id=any(r.participants) limit 1
) room on true
left join lateral (
 select w.title from public.erika_world_current w where w.kind='location' and w.state='current'
   and w.audience @> array['alex',p.character_id] and p.character_id=any(w.participants)
   and (w.starts_at is null or w.starts_at<=now()) and (w.ends_at is null or w.ends_at>now())
 order by w.recorded_at desc limit 1
) location on true
left join lateral (
 select w.title from public.erika_world_current w where w.kind='activity' and w.state='current'
   and w.audience @> array['alex',p.character_id] and p.character_id=any(w.participants)
   and (w.starts_at is null or w.starts_at<=now()) and (w.ends_at is null or w.ends_at>now())
 order by w.recorded_at desc limit 1
) activity on true
left join lateral (
 select case when a.emotion in ('relieved','warm','amused') then 'Upbeat'
   when a.emotion in ('concerned','hurt','frustrated') then 'Subdued' else 'Steady' end vibe
 from public.erika_character_affect a where a.character_id=p.character_id and (a.source_type='career' or a.scope='group') and a.emotion is not null
   and a.observed_at>=now()-interval '3 hours' order by a.observed_at desc limit 1
) mood on true
left join lateral (
 select coalesce(jsonb_agg(to_jsonb(s) order by starts_at),'[]') items from (
   select job_title,workplace,starts_at,ends_at,state from public.erika_work_shifts
   where character_id=p.character_id and starts_at<b.until_at and ends_at>b.from_at
     and (state='completed' or (state='scheduled' and ends_at>now()))
   order by starts_at limit 5
 ) s
) shifts on true
left join lateral (
 select coalesce(jsonb_agg(to_jsonb(w) order by starts_at),'[]') items from (
   select title,starts_at,state from public.erika_world_current
   where kind in ('event','activity') and audience @> array['alex',p.character_id] and p.character_id=any(participants)
     and starts_at>=b.from_at and starts_at<b.until_at
     and (state='completed' or (state in ('confirmed','current') and (ends_at is null or ends_at>now())))
   order by starts_at limit 5
 ) w
) plans on true
left join lateral (
 select headline from public.erika_career_events where character_id=p.character_id and occurred_at>=now()-interval '7 days'
 order by occurred_at desc,id desc limit 1
) milestone on true
left join lateral (
 select pay_date from public.erika_fictional_transactions where character_id=p.character_id and kind='payday' and posted_at>=now()-interval '7 days'
 order by posted_at desc limit 1
) payment on true;
$$;

revoke all on function public.erika_shift_earnings(integer,integer,integer),public.erika_schedule_work_shift(uuid,text,timestamptz,timestamptz),
 public.erika_record_shift_outcome(uuid,text,integer),public.erika_settle_weekly_pay(),public.erika_record_career_event(uuid,text,text,jsonb),
 public.erika_recent_career_milestone(text),public.erika_finish_direct_milestone(uuid,bigint,text,text,text,text,uuid),
 public.erika_finish_social_milestone(uuid,timestamptz,bigint,text,jsonb,text,text,uuid),public.erika_pay_overview(),public.erika_today_summary()
 from public,anon,authenticated;
grant execute on function public.erika_shift_earnings(integer,integer,integer),public.erika_schedule_work_shift(uuid,text,timestamptz,timestamptz),
 public.erika_record_shift_outcome(uuid,text,integer),public.erika_settle_weekly_pay(),public.erika_record_career_event(uuid,text,text,jsonb),
 public.erika_recent_career_milestone(text),public.erika_finish_direct_milestone(uuid,bigint,text,text,text,text,uuid),
 public.erika_finish_social_milestone(uuid,timestamptz,bigint,text,jsonb,text,text,uuid),public.erika_pay_overview(),public.erika_today_summary()
 to service_role;
