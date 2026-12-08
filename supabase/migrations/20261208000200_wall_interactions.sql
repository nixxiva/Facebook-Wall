begin;

create schema if not exists wall_interactions_private;
revoke all on schema wall_interactions_private from public, anon, authenticated;

create table if not exists wall_interactions_private.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  browser_token uuid not null,
  primary key (post_id, browser_token)
);

alter table wall_interactions_private.post_likes enable row level security;
revoke all privileges on table wall_interactions_private.post_likes from public, anon, authenticated;

create or replace function public.wall_read_likes(post_ids uuid[], browser_token uuid)
returns table (post_id uuid, like_count integer, liked boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if post_ids is null or cardinality(post_ids) > 50 or browser_token is null then
    raise exception 'Provide a browser token and up to 50 post IDs' using errcode = '22023';
  end if;

  return query
    select posts.id,
           count(likes.post_id)::integer,
           coalesce(bool_or(likes.browser_token = wall_read_likes.browser_token), false)
    from public.posts
    left join wall_interactions_private.post_likes as likes on likes.post_id = posts.id
    where posts.id = any(post_ids)
    group by posts.id;
end
$$;

create or replace function public.wall_set_like(target_post uuid, browser_token uuid, desired boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if target_post is null or browser_token is null or desired is null then
    raise exception 'Provide a post ID, browser token, and desired like state' using errcode = '22023';
  end if;

  if desired then
    insert into wall_interactions_private.post_likes (post_id, browser_token)
      values (target_post, wall_set_like.browser_token)
      on conflict on constraint post_likes_pkey do nothing;
  else
    delete from wall_interactions_private.post_likes as likes
      where likes.post_id = target_post and likes.browser_token = wall_set_like.browser_token;
  end if;
end
$$;

revoke all on function public.wall_read_likes(uuid[], uuid) from public, anon, authenticated;
revoke all on function public.wall_set_like(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.wall_read_likes(uuid[], uuid) to anon;
grant execute on function public.wall_set_like(uuid, uuid, boolean) to anon;

create table if not exists public.wall_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_name text not null default 'Anonymous',
  body text not null,
  created_at timestamptz not null default now(),
  constraint wall_comment_author_valid check (
    char_length(author_name) <= 60
    and btrim(author_name, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
  ),
  constraint wall_comment_body_valid check (
    char_length(body) <= 280
    and btrim(body, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
  )
);

create index if not exists wall_comments_post_order
  on public.wall_post_comments (post_id, created_at desc, id desc);

alter table public.wall_post_comments enable row level security;
revoke all privileges on table public.wall_post_comments from public, anon, authenticated;
grant select (id, post_id, author_name, body, created_at) on public.wall_post_comments to anon;
grant insert (id, post_id, author_name, body) on public.wall_post_comments to anon;

drop policy if exists wall_read_comments on public.wall_post_comments;
create policy wall_read_comments on public.wall_post_comments
  for select to anon using (true);

drop policy if exists wall_create_comments on public.wall_post_comments;
create policy wall_create_comments on public.wall_post_comments
  for insert to anon with check (true);

commit;
