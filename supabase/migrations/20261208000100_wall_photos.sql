begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wall-photos', 'wall-photos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1
    from storage.buckets
    where id = 'wall-photos'
      and name = 'wall-photos'
      and public is true
      and file_size_limit = 3145728
      and allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']
      and allowed_mime_types <@ array['image/jpeg', 'image/png', 'image/webp']
  ) then
    raise exception 'Review the existing wall-photos bucket before applying the migration';
  end if;
  if not (select relrowsecurity from pg_catalog.pg_class where oid = 'storage.objects'::regclass) then
    raise exception 'Enable row-level security on storage.objects before applying the migration';
  end if;
end
$$;

alter table public.posts add column if not exists photo_path text;
alter table public.posts drop constraint if exists wall_photo_path_matches_post;
alter table public.posts
  add constraint wall_photo_path_matches_post check (
    photo_path in (id::text || '.jpg', id::text || '.png', id::text || '.webp')
  );

grant select (photo_path), insert (photo_path) on public.posts to anon;

create or replace function public.wall_require_photo_object()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from storage.objects
    where bucket_id = 'wall-photos' and name = new.photo_path
  ) then
    raise exception 'Upload the Wall photo before saving its post' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.wall_require_photo_object() from public, anon, authenticated;

drop trigger if exists wall_require_photo_object on public.posts;
create trigger wall_require_photo_object
  before insert or update of photo_path on public.posts
  for each row when (new.photo_path is not null)
  execute function public.wall_require_photo_object();

drop policy if exists wall_photos_guest_upload on storage.objects;
create policy wall_photos_guest_upload on storage.objects
  for insert to anon
  with check (bucket_id = 'wall-photos');

-- Restrictive policies keep the Wall limits in force alongside broader policies for other buckets.
drop policy if exists wall_photos_require_post_filename on storage.objects;
create policy wall_photos_require_post_filename on storage.objects
  as restrictive for insert to anon, authenticated
  with check (
    bucket_id is distinct from 'wall-photos'
    or name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp)$'
  );

drop policy if exists wall_photos_disallow_listing on storage.objects;
create policy wall_photos_disallow_listing on storage.objects
  as restrictive for select to anon, authenticated
  using (bucket_id is distinct from 'wall-photos');

drop policy if exists wall_photos_disallow_updates on storage.objects;
create policy wall_photos_disallow_updates on storage.objects
  as restrictive for update to anon, authenticated
  using (bucket_id is distinct from 'wall-photos')
  with check (bucket_id is distinct from 'wall-photos');

drop policy if exists wall_photos_disallow_deletion on storage.objects;
create policy wall_photos_disallow_deletion on storage.objects
  as restrictive for delete to anon, authenticated
  using (bucket_id is distinct from 'wall-photos');

commit;
