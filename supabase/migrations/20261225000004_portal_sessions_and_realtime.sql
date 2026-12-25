-- Cadence SRM — Encrypted Portal Sessions (Remember Until Logout) & Expanded Realtime

alter table public.academia_connections
  add column if not exists poll_interval_seconds int not null default 30 check (poll_interval_seconds between 15 and 3600),
  add column if not exists live_watch_enabled boolean not null default false,
  add column if not exists last_checked_at timestamptz,
  add column if not exists last_change_at timestamptz,
  add column if not exists needs_user_action text;

-- Strictly private table: never directly readable/writable through PostgREST
create table if not exists private.portal_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  portal text not null check (portal in ('academia','evarsity')),
  netid_masked text,
  encrypted_credentials text,
  encrypted_cookies text,
  remember_until_logout boolean not null default true,
  poll_interval_seconds int not null default 30 check (poll_interval_seconds between 15 and 3600),
  session_status text not null default 'disconnected' check (session_status in ('disconnected','connected','syncing','needs_captcha','needs_reauth','error')),
  last_checked_at timestamptz,
  last_change_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (user_id, portal)
);

-- Safe status RPC (never returns encrypted_credentials or encrypted_cookies)
create or replace function public.get_my_portal_sessions()
returns table (
  portal text,
  netid_masked text,
  has_credentials boolean,
  has_cookies boolean,
  remember_until_logout boolean,
  poll_interval_seconds int,
  session_status text,
  last_checked_at timestamptz,
  last_change_at timestamptz,
  last_error text,
  updated_at timestamptz
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    ps.portal,
    ps.netid_masked,
    (ps.encrypted_credentials is not null and ps.encrypted_credentials <> '') as has_credentials,
    (ps.encrypted_cookies is not null and ps.encrypted_cookies <> '') as has_cookies,
    ps.remember_until_logout,
    ps.poll_interval_seconds,
    ps.session_status,
    ps.last_checked_at,
    ps.last_change_at,
    ps.last_error,
    ps.updated_at
  from private.portal_sessions ps
  where ps.user_id = (select auth.uid())
  order by ps.portal;
$$;

revoke execute on function public.get_my_portal_sessions() from PUBLIC, anon;
grant execute on function public.get_my_portal_sessions() to authenticated;

-- Authenticated upsert accepting server-side AES-256-GCM ciphertext only
create or replace function public.upsert_my_portal_session_encrypted(
  p_portal text,
  p_netid_masked text,
  p_encrypted_credentials text,
  p_encrypted_cookies text,
  p_remember_until_logout boolean default true,
  p_poll_interval_seconds int default 30,
  p_session_status text default 'connected',
  p_last_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Authentication required';
  end if;
  if p_portal not in ('academia','evarsity') then
    raise exception 'Invalid portal identifier';
  end if;
  insert into private.portal_sessions (
    user_id, portal, netid_masked, encrypted_credentials, encrypted_cookies,
    remember_until_logout, poll_interval_seconds, session_status, last_error, updated_at
  )
  values (
    uid,
    p_portal,
    p_netid_masked,
    nullif(p_encrypted_credentials, ''),
    nullif(p_encrypted_cookies, ''),
    coalesce(p_remember_until_logout, true),
    greatest(15, least(coalesce(p_poll_interval_seconds, 30), 3600)),
    case when p_session_status in ('disconnected','connected','syncing','needs_captcha','needs_reauth','error') then p_session_status else 'connected' end,
    p_last_error,
    now()
  )
  on conflict (user_id, portal) do update set
    netid_masked = coalesce(excluded.netid_masked, private.portal_sessions.netid_masked),
    encrypted_credentials = coalesce(excluded.encrypted_credentials, private.portal_sessions.encrypted_credentials),
    encrypted_cookies = coalesce(excluded.encrypted_cookies, private.portal_sessions.encrypted_cookies),
    remember_until_logout = excluded.remember_until_logout,
    poll_interval_seconds = excluded.poll_interval_seconds,
    session_status = excluded.session_status,
    last_error = excluded.last_error,
    updated_at = now();
end;
$$;

revoke execute on function public.upsert_my_portal_session_encrypted(text, text, text, text, boolean, int, text, text) from PUBLIC, anon;
grant execute on function public.upsert_my_portal_session_encrypted(text, text, text, text, boolean, int, text, text) to authenticated;

-- Wipe credentials & cookies immediately on logout or manual disconnect
create or replace function public.clear_my_portal_sessions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    return;
  end if;
  delete from private.portal_sessions where user_id = uid;
  update public.academia_connections
  set sync_status = 'not_connected',
      live_watch_enabled = false,
      needs_user_action = null,
      sync_error = null,
      updated_at = now()
  where user_id = uid;
end;
$$;

revoke execute on function public.clear_my_portal_sessions() from PUBLIC, anon;
grant execute on function public.clear_my_portal_sessions() to authenticated;

-- Expand Supabase Realtime so Academia/eVarsity changes reflect within ~1 second across Web, APK & .exe
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'student_enrollments',
    'student_academic_records',
    'academia_connections',
    'academic_change_events',
    'personal_events',
    'study_plans',
    'academic_calendar_days'
  ]
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
