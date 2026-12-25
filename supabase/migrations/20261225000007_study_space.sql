-- Cadence SRM — A student's own tasks, notes, saved files, and focus sessions.

create table public.student_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  course_code text check (char_length(course_code) <= 20),
  due_at timestamptz,
  important boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index student_tasks_user_idx on public.student_tasks (user_id, done_at, due_at);

create table public.student_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 100000),
  subject text check (char_length(subject) <= 120),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index student_notes_user_idx on public.student_notes (user_id, pinned desc, updated_at desc);

create table public.study_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  resource_key text not null check (char_length(resource_key) <= 60),
  slug text not null check (char_length(slug) <= 160),
  subject text not null check (char_length(subject) <= 200),
  name text not null check (char_length(name) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, resource_key)
);

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null default '' check (char_length(label) <= 200),
  minutes int not null check (minutes between 1 and 600),
  ended_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index focus_sessions_user_idx on public.focus_sessions (user_id, ended_at desc);

do $$
declare
  tbl text;
begin
  foreach tbl in array array['student_tasks', 'student_notes', 'study_bookmarks', 'focus_sessions'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      tbl || '_own', tbl
    );
    execute format('revoke all on public.%I from anon', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tbl);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', tbl || '_touch', tbl);
    execute format('alter publication supabase_realtime add table public.%I', tbl);
  end loop;
end $$;
