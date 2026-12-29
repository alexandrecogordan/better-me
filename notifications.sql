-- Better Me: notifications and the calendar link.
-- Run once in Supabase > SQL Editor, after the "better-me" function is deployed. Running it twice is harmless.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Keys and a list of what was already sent. Only the function can read them.
create table if not exists public.app_keys (name text primary key, value jsonb not null);
create table if not exists public.sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  tag text not null, at timestamptz not null default now(), primary key (user_id, tag));
alter table public.app_keys enable row level security;
alter table public.sent enable row level security;
revoke all on public.app_keys, public.sent from anon, authenticated;

create or replace function public.bm_key(n text, v jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if v is not null then insert into public.app_keys(name, value) values (n, v) on conflict do nothing; end if;
  return (select k.value from public.app_keys k where k.name = n);
end $$;
create or replace function public.bm_devices(u uuid default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', i.user_id, 'key', i.key, 'value', i.value) order by i.key), '[]'::jsonb)
  from public.items i where i.key like 'push:%' and jsonb_typeof(i.value) = 'object' and (u is null or i.user_id = u) $$;
create or replace function public.bm_rows(u uuid, p text[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(i.key, i.value), '{}'::jsonb)
  from public.items i where i.user_id = u and i.key like any(p) and jsonb_typeof(i.value) <> 'null' $$;
create or replace function public.bm_feed(t text) returns uuid language sql stable security definer set search_path = '' as $$
  select i.user_id from public.items i where i.key = 'set:feed' and i.value = to_jsonb(t) limit 1 $$;
create or replace function public.bm_claim(u uuid, t text) returns boolean language plpgsql security definer set search_path = '' as $$
begin insert into public.sent(user_id, tag) values (u, t) on conflict do nothing; return found; end $$;
create or replace function public.bm_free(u uuid, t text) returns void language sql security definer set search_path = '' as $$
  delete from public.sent where user_id = u and tag = t $$;
create or replace function public.bm_gone(u uuid, k text) returns void language sql security definer set search_path = '' as $$
  update public.items set value = null, at = greatest(at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint) where user_id = u and key = k $$;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'bm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop; end $$;

insert into public.app_keys values ('cron', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))) on conflict do nothing;

-- Check every five minutes.
select cron.schedule('better-me', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://qpveitdkfhqcfhsgfbdl.supabase.co/functions/v1/better-me',
    headers := jsonb_build_object('content-type', 'application/json', 'apikey', 'sb_publishable_UFBfYXu6kiXefxFRZJsbGQ_ugHfOL_q', 'x-cron', (select value #>> '{}' from public.app_keys where name = 'cron')),
    body := '{}'::jsonb) $$);
select cron.schedule('better-me-tidy', '17 3 * * 0', $$
  delete from public.sent where at < now() - interval '400 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
