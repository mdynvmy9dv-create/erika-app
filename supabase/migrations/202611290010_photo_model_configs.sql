create table public.erika_photo_model_configs (
  id bigint generated always as identity primary key,
  model text not null check(model ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$' and length(model) <= 160),
  version text not null check(version ~ '^[a-f0-9]{64}$'),
  trigger text not null check(length(trigger) between 1 and 80),
  parameters jsonb not null default '{}' check(jsonb_typeof(parameters) = 'object' and not parameters ? 'prompt'),
  label text not null check(length(label) between 1 and 120),
  created_at timestamptz not null default now()
);
create table public.erika_photo_model_active (
  id integer primary key check(id = 1),
  config_id bigint not null references public.erika_photo_model_configs(id)
);
alter table public.erika_photo_model_configs enable row level security;
alter table public.erika_photo_model_active enable row level security;
revoke all on public.erika_photo_model_configs, public.erika_photo_model_active from public, anon, authenticated;
grant select,insert on public.erika_photo_model_configs to service_role;
grant select,insert,update on public.erika_photo_model_active to service_role;
with saved as (
  insert into public.erika_photo_model_configs(model,version,trigger,label)
  values ('mdynvmy9dv-create/erikafinal','4bad9e6b5d56fafc94e485713e811282ac2102a3f5df5da22fa95c3099daf236','ERIKAFINAL','Original pin (archived)')
  returning id
)
insert into public.erika_photo_model_active(id,config_id) select 1,id from saved;
