alter table public.erika_room_sessions
  add column thread_id text references public.erika_conversation_threads(id);

create or replace function public.erika_today_summary()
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
 where r.ended_at is null and r.started_at<=now() and p.character_id=any(r.participants)
   and (r.thread_id is null or exists (
     select 1 from public.erika_conversation_members member
     where member.thread_id=r.thread_id and member.participant='alex'
   ))
 limit 1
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
