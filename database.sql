-- Better Me: one private table and one private photo folder.
-- Paste all of this into Supabase > SQL Editor, then press Run. Running it twice is harmless.
create table if not exists public.items (
  user_id  uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  key      text        not null check (char_length(key) between 1 and 200),
  value    jsonb,
  at       bigint      not null,
  saved_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);
create index if not exists items_saved on public.items (user_id, saved_at);

-- The newest change always wins, whichever device sends it first.
create or replace function public.keep_newest() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.at <= old.at then return null; end if;
  new.saved_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists keep_newest on public.items;
create trigger keep_newest before insert or update on public.items for each row execute function public.keep_newest();

-- Only you can see or change your own rows.
alter table public.items enable row level security;
revoke all on public.items from anon;
grant select, insert, update, delete on public.items to authenticated;
drop policy if exists "own rows" on public.items;
create policy "own rows" on public.items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Changes appear on your other devices straight away.
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;

-- Private photos, in a folder only you can open.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];
drop policy if exists "own photos" on storage.objects;
create policy "own photos" on storage.objects for all to authenticated
  using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
