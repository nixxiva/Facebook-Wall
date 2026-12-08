begin;

set local role anon;

do $$
declare
  post_id uuid := gen_random_uuid();
  denied_statement text;
  invalid_body text;
  invalid_name text;
begin
  insert into public.posts (id, body) values (post_id, 'Plain text');
  if not exists (
    select 1 from public.posts
    where id = post_id and author_name = 'Anonymous'
      and body = 'Plain text' and created_at is not null
  ) then
    raise exception 'Guest cannot read the saved post, anonymous name, and timestamp';
  end if;

  insert into public.posts (author_name, body)
    values (repeat(U&'\+01F642', 60), repeat(U&'\+01F642', 280));

  foreach invalid_body in array array[null::text, '', U&'\0009\00A0\2028\FEFF', repeat(U&'\+01F642', 281)]
  loop
    begin
      insert into public.posts (body) values (invalid_body);
      raise exception 'An invalid body was accepted';
    exception when check_violation or not_null_violation then
      null;
    end;
  end loop;

  foreach invalid_name in array array[null::text, '', U&'\0009\00A0\FEFF', repeat(U&'\+01F642', 61)]
  loop
    begin
      insert into public.posts (author_name, body) values (invalid_name, 'Valid body');
      raise exception 'An invalid name was accepted';
    exception when check_violation or not_null_violation then
      null;
    end;
  end loop;

  begin
    insert into public.posts (id, body) values (post_id, 'Different text');
    raise exception 'A duplicate post ID was accepted';
  exception when unique_violation then
    null;
  end;

  foreach denied_statement in array array[
    'insert into public.posts (user_id, body) values (gen_random_uuid(), ''Forged author'')',
    'insert into public.posts (created_at, body) values (now(), ''Forged timestamp'')',
    'select user_id from public.posts',
    'update public.posts set body = ''Changed'' where id = $1',
    'delete from public.posts where id = $1'
  ]
  loop
    begin
      execute denied_statement using post_id;
      raise exception 'A privileged guest operation was accepted: %', denied_statement;
    exception when insufficient_privilege then
      null;
    end;
  end loop;
end
$$;

rollback;
