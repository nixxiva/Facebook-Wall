begin;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  body text,
  created_at timestamptz default now()
);

do $$
declare
  unexpected_policies text;
begin
  select string_agg(policyname, ', ' order by policyname)
    into unexpected_policies
    from pg_policies
    where schemaname = 'public'
      and tablename = 'posts'
      and policyname not in ('wall_read_posts', 'wall_create_posts');

  if unexpected_policies is not null then
    raise exception 'Review existing posts policies before migrating: %', unexpected_policies;
  end if;
end
$$;

alter table public.posts
  add column if not exists author_name text not null default 'Anonymous';

alter table public.posts
  alter column author_name set default 'Anonymous',
  alter column author_name set not null,
  alter column created_at set not null,
  drop constraint if exists wall_body_valid,
  drop constraint if exists wall_author_name_valid;

-- Match the complete whitespace set removed by JavaScript String.trim().
alter table public.posts
  add constraint wall_body_valid check (
    body is not null
    and char_length(body) <= 280
    and btrim(body, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
  ),
  add constraint wall_author_name_valid check (
    char_length(author_name) <= 60
    and btrim(author_name, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
  );

alter table public.posts enable row level security;

revoke all privileges on table public.posts from public, anon, authenticated;
grant select (id, author_name, body, created_at) on public.posts to anon;
grant insert (id, author_name, body) on public.posts to anon;

drop policy if exists wall_read_posts on public.posts;
create policy wall_read_posts on public.posts
  for select to anon using (true);

drop policy if exists wall_create_posts on public.posts;
create policy wall_create_posts on public.posts
  for insert to anon with check (true);

do $$
begin
  if has_table_privilege('anon', 'public.posts', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
    or has_column_privilege('anon', 'public.posts', 'user_id', 'SELECT, INSERT')
    or has_column_privilege('anon', 'public.posts', 'created_at', 'INSERT')
    or has_any_column_privilege('anon', 'public.posts', 'UPDATE, REFERENCES')
  then
    raise exception 'Review existing column grants and role memberships for public.posts';
  end if;

  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime' and pubinsert
  ) then
    raise exception 'Enable inserts on the supabase_realtime publication before migrating';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'posts'
  ) then
    alter publication supabase_realtime add table public.posts;
  end if;
end
$$;

commit;
