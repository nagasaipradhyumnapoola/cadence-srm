-- Cadence SRM — Class spaces with shared internal exam dates.
-- A class representative enters each exam once. Classmates read that same row, so an edit or a
-- removal reaches every calendar and there are no copies to keep in step.

create table public.class_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  join_code text not null unique default upper(left(replace(gen_random_uuid()::text, '-', ''), 10)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.class_members (
  class_id uuid not null references public.class_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- owner: runs the class. rep: may set exams. member: sees them.
  role text not null default 'member' check (role in ('owner', 'rep', 'member')),
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index class_members_user_idx on public.class_members (user_id);
create unique index class_members_one_owner on public.class_members (class_id) where role = 'owner';

create table public.class_exams (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.class_groups(id) on delete cascade,
  exam_name text not null check (char_length(btrim(exam_name)) between 1 and 60),
  subject text not null check (char_length(btrim(subject)) between 1 and 160),
  course_code text check (char_length(course_code) <= 20),
  exam_date date not null check (exam_date between '2020-01-01' and '2100-01-01'),
  start_time time,
  end_time time,
  venue text check (char_length(venue) <= 120),
  syllabus text check (char_length(syllabus) <= 2000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time is null or (start_time is not null and end_time > start_time))
);
create index class_exams_date_idx on public.class_exams (class_id, exam_date);
-- One entry per exam per subject.
create unique index class_exams_once on public.class_exams (class_id, lower(btrim(exam_name)), lower(btrim(subject)));

-- Reads membership without going through its own policy, which would loop.
create or replace function private.class_role(p_class_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.class_members m where m.class_id = p_class_id and m.user_id = (select auth.uid());
$$;
revoke execute on function private.class_role(uuid) from PUBLIC, anon;
grant usage on schema private to authenticated;
grant execute on function private.class_role(uuid) to authenticated;

alter table public.class_groups enable row level security;
alter table public.class_members enable row level security;
alter table public.class_exams enable row level security;

create policy "class_groups_read" on public.class_groups for select to authenticated using (private.class_role(id) is not null);
create policy "class_members_read" on public.class_members for select to authenticated using (user_id = (select auth.uid()));
create policy "class_exams_read" on public.class_exams for select to authenticated using (private.class_role(class_id) is not null);
create policy "class_exams_add" on public.class_exams for insert to authenticated with check (private.class_role(class_id) in ('owner', 'rep'));
create policy "class_exams_edit" on public.class_exams for update to authenticated
  using (private.class_role(class_id) in ('owner', 'rep')) with check (private.class_role(class_id) in ('owner', 'rep'));
create policy "class_exams_remove" on public.class_exams for delete to authenticated using (private.class_role(class_id) in ('owner', 'rep'));

revoke all on public.class_groups, public.class_members, public.class_exams from anon, authenticated;
-- Classes and memberships change only through the functions below.
grant select on public.class_groups, public.class_members, public.class_exams to authenticated;
grant delete on public.class_exams to authenticated;
grant insert (id, class_id, exam_name, subject, course_code, exam_date, start_time, end_time, venue, syllabus) on public.class_exams to authenticated;
grant update (exam_name, subject, course_code, exam_date, start_time, end_time, venue, syllabus) on public.class_exams to authenticated;

create or replace function private.stamp_class_exam()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;
create trigger class_exams_stamp before update on public.class_exams for each row execute function private.stamp_class_exam();

create or replace function public.create_class(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_class public.class_groups;
begin
  if v_uid is null then return jsonb_build_object('error', 'Sign in first.'); end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then
    return jsonb_build_object('error', 'Give the class a name of 2 to 80 characters.');
  end if;
  if (select count(*) from public.class_groups where created_by = v_uid) >= 5 then
    return jsonb_build_object('error', 'You can create up to 5 classes.');
  end if;
  insert into public.class_groups (name, created_by) values (btrim(p_name), v_uid) returning * into v_class;
  insert into public.class_members (class_id, user_id, role) values (v_class.id, v_uid, 'owner');
  return jsonb_build_object('ok', true, 'id', v_class.id, 'name', v_class.name, 'join_code', v_class.join_code);
end;
$$;

create or replace function public.join_class(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_class public.class_groups;
begin
  if v_uid is null then return jsonb_build_object('error', 'Sign in first.'); end if;
  select * into v_class from public.class_groups
  where join_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
  for update;
  if not found then return jsonb_build_object('error', 'No class has that code. Check it with your class rep.'); end if;
  if (select count(*) from public.class_members where class_id = v_class.id) >= 300 then
    return jsonb_build_object('error', 'That class is full.');
  end if;
  insert into public.class_members (class_id, user_id) values (v_class.id, v_uid) on conflict do nothing;
  return jsonb_build_object('ok', true, 'id', v_class.id, 'name', v_class.name);
end;
$$;

create or replace function public.leave_class(p_class_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_next uuid;
begin
  perform 1 from public.class_groups where id = p_class_id for update;
  delete from public.class_members where class_id = p_class_id and user_id = v_uid returning role into v_role;
  if v_role is null then return jsonb_build_object('error', 'You are not in that class.'); end if;
  if v_role = 'owner' then
    -- The class passes to a rep, or else to whoever joined first. An empty class is removed.
    select user_id into v_next from public.class_members
    where class_id = p_class_id order by (role = 'rep') desc, joined_at limit 1;
    if v_next is null then
      delete from public.class_groups where id = p_class_id;
    else
      update public.class_members set role = 'owner' where class_id = p_class_id and user_id = v_next;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.set_class_role(p_class_id uuid, p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.class_role(p_class_id) is distinct from 'owner' then
    return jsonb_build_object('error', 'Only the class owner can do that.');
  end if;
  if p_user_id = auth.uid() then return jsonb_build_object('error', 'You already run this class.'); end if;
  if p_role = 'removed' then
    delete from public.class_members where class_id = p_class_id and user_id = p_user_id;
  elsif p_role in ('rep', 'member') then
    update public.class_members set role = p_role where class_id = p_class_id and user_id = p_user_id;
  else
    return jsonb_build_object('error', 'Unknown role.');
  end if;
  if not found then return jsonb_build_object('error', 'That person is not in the class.'); end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Replaces a code that was shared too widely.
create or replace function public.reset_class_code(p_class_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if private.class_role(p_class_id) is distinct from 'owner' then
    return jsonb_build_object('error', 'Only the class owner can do that.');
  end if;
  update public.class_groups set join_code = upper(left(replace(gen_random_uuid()::text, '-', ''), 10))
  where id = p_class_id returning join_code into v_code;
  return jsonb_build_object('ok', true, 'join_code', v_code);
end;
$$;

-- Names and roles only, and only for people in the same class.
create or replace function public.class_roster(p_class_id uuid)
returns table (user_id uuid, full_name text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, coalesce(nullif(p.full_name, ''), 'Student'), m.role, m.joined_at
  from public.class_members m
  left join public.profiles p on p.id = m.user_id
  where m.class_id = p_class_id and private.class_role(p_class_id) is not null
  order by array_position(array['owner', 'rep', 'member'], m.role), 2;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'create_class(text)', 'join_class(text)', 'leave_class(uuid)', 'set_class_role(uuid, uuid, text)',
    'reset_class_code(uuid)', 'class_roster(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from PUBLIC, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;

-- One notice per classmate for each save, however many exams it holds.
create or replace function private.notify_class_exams()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    insert into public.notifications (user_id, kind, title, body, deep_link)
    select m.user_id, 'class_exam', 'Exam changed',
           string_agg(n.exam_name || ' ' || n.subject || ': ' || to_char(n.exam_date, 'DD Mon') || coalesce(', ' || to_char(n.start_time, 'HH12:MI AM'), '')
             || coalesce(', ' || nullif(n.venue, ''), ''), '; ' order by n.exam_date),
           '/exams'
    from new_rows n
    join old_rows o on o.id = n.id
    join public.class_groups g on g.id = n.class_id
    join public.class_members m on m.class_id = n.class_id
    where m.user_id is distinct from (select auth.uid())
      and (n.exam_date, n.start_time, n.end_time, n.venue, n.syllabus, n.exam_name, n.subject)
          is distinct from (o.exam_date, o.start_time, o.end_time, o.venue, o.syllabus, o.exam_name, o.subject)
    group by m.user_id;
  elsif tg_op = 'INSERT' then
    insert into public.notifications (user_id, kind, title, body, deep_link)
    select m.user_id, 'class_exam', case when count(*) = 1 then 'New exam date' else count(*) || ' new exam dates' end,
           left(string_agg(n.exam_name || ' ' || n.subject || ': ' || to_char(n.exam_date, 'DD Mon'), '; ' order by n.exam_date), 600),
           '/exams'
    from new_rows n
    join public.class_groups g on g.id = n.class_id
    join public.class_members m on m.class_id = n.class_id
    where m.user_id is distinct from (select auth.uid())
    group by m.user_id;
  else
    insert into public.notifications (user_id, kind, title, body, deep_link)
    select m.user_id, 'class_exam', 'Exam removed',
           left(string_agg(o.exam_name || ' ' || o.subject || ' on ' || to_char(o.exam_date, 'DD Mon'), '; ' order by o.exam_date), 600),
           '/exams'
    from old_rows o
    -- No match when the whole class is being removed, so that stays quiet.
    join public.class_groups g on g.id = o.class_id
    join public.class_members m on m.class_id = o.class_id
    where m.user_id is distinct from (select auth.uid()) and o.exam_date >= current_date
    group by m.user_id;
  end if;
  return null;
end;
$$;
create trigger class_exams_notify_add after insert on public.class_exams
  referencing new table as new_rows for each statement execute function private.notify_class_exams();
create trigger class_exams_notify_edit after update on public.class_exams
  referencing old table as old_rows new table as new_rows for each statement execute function private.notify_class_exams();
create trigger class_exams_notify_remove after delete on public.class_exams
  referencing old table as old_rows for each statement execute function private.notify_class_exams();

alter publication supabase_realtime add table public.class_exams;

-- Exam times count as busy, so nobody can book a meeting over them.
alter function private.class_intervals(uuid, timestamptz, timestamptz) rename to timetable_intervals;
create or replace function private.class_intervals(p_user_id uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.starts_at, t.ends_at from private.timetable_intervals(p_user_id, p_from, p_to) t
  union
  select x.starts_at, x.ends_at
  from (
    select (e.exam_date + e.start_time) at time zone 'Asia/Kolkata' as starts_at,
           coalesce(e.exam_date + e.end_time, e.exam_date + e.start_time + interval '2 hours') at time zone 'Asia/Kolkata' as ends_at
    from public.class_members m
    join public.class_exams e on e.class_id = m.class_id
    where m.user_id = p_user_id and e.start_time is not null
  ) x
  where x.ends_at > p_from and x.starts_at < p_to;
$$;
revoke execute on function private.class_intervals(uuid, timestamptz, timestamptz) from PUBLIC, anon, authenticated;
