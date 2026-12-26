-- Cadence SRM: notices on the phone and on Windows, also when the app is closed.
-- Each app holds a random key of its own. The key only reads new notices, so a lost phone never gives away the account.
-- Safe to run again.

create table if not exists private.notice_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key_hash bytea not null unique,
  platform text not null check (platform in ('android', 'windows')),
  linked_at timestamptz not null default now(),
  seen_until timestamptz not null default now(),
  given uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  checked_at timestamptz not null default now()
);
-- The sign-in the key came from. When that ends, for example with a new password, so does the key.
alter table private.notice_devices add column if not exists session_id uuid;
create index if not exists notice_devices_user_idx on private.notice_devices (user_id, checked_at desc);
revoke all on private.notice_devices from public, anon, authenticated;

-- A key stops working when the password changes, so a lost phone goes quiet too.
create or replace function private.forget_notice_devices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.notice_devices where user_id = new.id;
  return new;
end;
$$;
revoke all on function private.forget_notice_devices() from public, anon, authenticated;
drop trigger if exists on_auth_password_changed on auth.users;
create trigger on_auth_password_changed
  after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function private.forget_notice_devices();

-- What people write themselves cannot take the name of a notice the server is about to write, for them or for someone else.
create or replace function private.own_dedup_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'UPDATE' then
      new.dedup_key := old.dedup_key;
    elsif new.dedup_key is not null then
      new.dedup_key := 'own-' || coalesce(auth.uid()::text, '') || '-' || new.dedup_key;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists notifications_own_dedup_key on public.notifications;
create trigger notifications_own_dedup_key before insert or update on public.notifications
  for each row execute function private.own_dedup_key();

-- Called by the signed-in app. The same key again changes nothing, unless another account now uses the app.
create or replace function public.add_notice_device(p_key text, p_platform text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  -- A token still reads as valid for a while after its sign-in ended, so ask for the sign-in itself.
  if not exists (select 1 from auth.sessions where id = v_session and user_id = v_user) then
    return false;
  end if;
  if v_user is null or p_key is null or p_key !~ '^[0-9a-f]{64}$' or p_platform is null or p_platform not in ('android', 'windows') then
    return false;
  end if;
  insert into private.notice_devices as d (user_id, key_hash, platform, session_id)
  values (v_user, sha256(convert_to(p_key, 'UTF8')), p_platform, v_session)
  on conflict (key_hash) do update
    set user_id = excluded.user_id, platform = excluded.platform, linked_at = now(), seen_until = now(), given = '{}', checked_at = now()
    where d.user_id <> excluded.user_id or d.checked_at <= now() - interval '60 days';
  update private.notice_devices set session_id = v_session where key_hash = sha256(convert_to(p_key, 'UTF8')) and session_id is distinct from v_session;
  -- Old phones drop off by themselves.
  delete from private.notice_devices where user_id = v_user and id not in (
    select id from private.notice_devices where user_id = v_user order by checked_at desc, created_at desc limit 10
  );
  return true;
end;
$$;

-- Whoever holds the key may switch it off. No account is needed, so signing out always works.
create or replace function public.remove_notice_device(p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.notice_devices where key_hash = sha256(convert_to(coalesce(p_key, ''), 'UTF8'));
$$;

-- For a lost phone: every phone and computer of this account goes quiet until Cadence is opened there again.
create or replace function public.remove_my_notice_devices()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (delete from private.notice_devices where user_id = auth.uid() returning 1)
  select count(*)::integer from gone;
$$;

-- Things that are about to happen, written once each as ordinary notices.
create or replace function private.add_due_reminders(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local timestamp := now() at time zone 'Asia/Kolkata';
begin
  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  select p_user, 'meeting_soon', 'Meeting at ' || to_char(m.starts_at at time zone 'Asia/Kolkata', 'FMHH12:MI am'),
    concat_ws(', ', m.title, nullif(btrim(m.location), '')), '/meetings', 'soon-meeting-' || m.id || '-' || extract(epoch from m.starts_at)::bigint || '-' || p_user
  from public.meetings m
  where m.host_id = p_user and m.status = 'confirmed' and m.starts_at > now() and m.starts_at <= now() + interval '35 minutes'
  on conflict (dedup_key) do nothing;

  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  select p_user, 'task_due', 'Due soon: ' || left(t.title, 120), 'By ' || to_char(t.due_at at time zone 'Asia/Kolkata', 'FMHH12:MI am'), '/tasks',
    'soon-task-' || t.id || '-' || extract(epoch from t.due_at)::bigint
  from public.student_tasks t
  where t.user_id = p_user and t.done_at is null and t.due_at > now() and t.due_at <= now() + interval '75 minutes'
  on conflict (dedup_key) do nothing;

  -- The evening before an exam.
  if v_local::time >= '17:00' then
    insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
    select p_user, 'exam_tomorrow', 'Exam tomorrow: ' || e.subject,
      concat_ws(', ', e.exam_name, to_char(e.start_time, 'FMHH12:MI am'), nullif(btrim(e.venue), '')), '/exams',
      'tomorrow-exam-' || e.id || '-' || e.exam_date || '-' || p_user
    from public.class_exams e join public.class_members m on m.class_id = e.class_id
    where m.user_id = p_user and e.exam_date = v_local::date + 1
    on conflict (dedup_key) do nothing;
  end if;
end;
$$;

-- New unread notices for the app that holds this key, each given out once.
create or replace function public.device_notices(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device private.notice_devices;
  v_items jsonb;
  v_until timestamptz;
  v_ids uuid[];
begin
  select d.* into v_device from private.notice_devices d
  where d.key_hash = sha256(convert_to(coalesce(p_key, ''), 'UTF8')) and d.checked_at > now() - interval '60 days'
    and exists (select 1 from auth.sessions s where s.id = d.session_id and s.user_id = d.user_id)
  for update of d;
  if v_device.id is null then
    return jsonb_build_object('known', false, 'items', '[]'::jsonb);
  end if;

  perform private.add_due_reminders(v_device.user_id);

  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', left(n.title, 160), 'body', left(n.body, 400),
      'path', case when n.deep_link ~ '^/[^/\\]' and n.deep_link !~ '^/(m|poll)/' then n.deep_link else '/notifications' end) order by n.created_at), '[]'::jsonb), max(n.created_at), coalesce(array_agg(n.id), '{}')
  into v_items, v_until, v_ids
  from (
    select * from public.notifications
    where user_id = v_device.user_id and delivery_status = 'unread' and scheduled_for <= now()
      -- Look back a little: a notice carries the time its work began, and may only become visible after a later one.
      and created_at > greatest(v_device.seen_until - interval '2 minutes', v_device.linked_at) and id <> all (v_device.given)
    order by created_at desc limit 5
  ) n;

  update private.notice_devices set seen_until = greatest(seen_until, v_until), given = (v_ids || given)[1:40], checked_at = now() where id = v_device.id;
  return jsonb_build_object('known', true, 'items', v_items);
end;
$$;

revoke all on function private.add_due_reminders(uuid) from public, anon, authenticated;
revoke all on function public.add_notice_device(text, text) from public, anon;
grant execute on function public.add_notice_device(text, text) to authenticated;
revoke all on function public.remove_my_notice_devices() from public, anon;
grant execute on function public.remove_my_notice_devices() to authenticated;
revoke all on function public.remove_notice_device(text), public.device_notices(text) from public;
grant execute on function public.remove_notice_device(text), public.device_notices(text) to anon, authenticated;

notify pgrst, 'reload schema';
