begin;

insert into public.posts (id, body)
values ('94babbd0-2532-4d46-9ac4-1316fed95b94', 'Wall interactions check');

set local role anon;

do $$
declare
  post uuid := '94babbd0-2532-4d46-9ac4-1316fed95b94';
  token_a uuid := gen_random_uuid();
  token_b uuid := gen_random_uuid();
  comment_id uuid := gen_random_uuid();
  denied_statement text;
  invalid_body text;
begin
  if not row_security_active('public.wall_post_comments') then
    raise exception 'Comment row-level security is inactive for the test role';
  end if;

  if not exists (
    select 1 from public.wall_read_likes(array[post, post], token_a)
    where post_id = post and like_count = 0 and not liked
  ) then
    raise exception 'A post without likes must return a zero count';
  end if;

  perform public.wall_set_like(post, token_a, true);
  perform public.wall_set_like(post, token_a, true);
  perform public.wall_set_like(post, token_b, true);

  if not exists (
    select 1 from public.wall_read_likes(array[post], token_a)
    where post_id = post and like_count = 2 and liked
  ) then
    raise exception 'Repeating Like created a duplicate or returned the wrong state';
  end if;

  perform public.wall_set_like(post, token_a, false);
  perform public.wall_set_like(post, token_a, false);

  if not exists (
    select 1 from public.wall_read_likes(array[post], token_a)
    where post_id = post and like_count = 1 and not liked
  ) or not exists (
    select 1 from public.wall_read_likes(array[post], token_b)
    where post_id = post and like_count = 1 and liked
  ) then
    raise exception 'Unliking changed another browser token or returned the wrong state';
  end if;

  begin
    perform public.wall_read_likes(array_fill(post, array[51]), token_a);
    raise exception 'The likes API accepted more than 50 IDs';
  exception when invalid_parameter_value then
    null;
  end;

  insert into public.wall_post_comments (id, post_id, body)
    values (comment_id, post, repeat(U&'\+01F642', 280));

  if not exists (
    select id, post_id, author_name, body, created_at from public.wall_post_comments
    where id = comment_id and post_id = post
      and author_name = 'Anonymous' and char_length(body) = 280 and created_at is not null
  ) then
    raise exception 'A signed-out visitor cannot read a saved comment';
  end if;

  foreach invalid_body in array array[null::text, '', U&'\0009\00A0\FEFF', repeat(U&'\+01F642', 281)]
  loop
    begin
      insert into public.wall_post_comments (post_id, body) values (post, invalid_body);
      raise exception 'An invalid comment body was accepted';
    exception when check_violation or not_null_violation then
      null;
    end;
  end loop;

  begin
    insert into public.wall_post_comments (id, post_id, body) values (comment_id, post, 'Duplicate');
    raise exception 'A duplicate comment ID was accepted';
  exception when unique_violation then
    null;
  end;

  foreach denied_statement in array array[
    'select browser_token from wall_interactions_private.post_likes',
    'insert into public.wall_post_comments (post_id, body, created_at) values ($1, ''Forged timestamp'', now())',
    'update public.wall_post_comments set body = ''Changed'' where post_id = $1',
    'delete from public.wall_post_comments where post_id = $1'
  ]
  loop
    begin
      execute denied_statement using post;
      raise exception 'A privileged guest operation was accepted: %', denied_statement;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end
$$;

rollback;
