-- Cadence SRM — RLS Policies, Triggers, Atomic Booking RPCs & Cron Helpers

-- =============================================================================
-- ENABLE RLS ON ALL PUBLIC TABLES
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.academic_sources enable row level security;
alter table public.academic_calendar_days enable row level security;
alter table public.calendar_reconciliation_diffs enable row level security;
alter table public.batch_slot_templates enable row level security;
alter table public.curriculum_rows enable row level security;
alter table public.campus_rooms enable row level security;
alter table public.student_enrollments enable row level security;
alter table public.student_academic_records enable row level security;
alter table public.student_attendance_logs enable row level security;
alter table public.academia_connections enable row level security;
alter table public.academic_change_events enable row level security;
alter table public.event_types enable row level security;
alter table public.one_time_links enable row level security;
alter table public.availability_rules enable row level security;
alter table public.personal_events enable row level security;
alter table public.contacts enable row level security;
alter table public.contact_groups enable row level security;
alter table public.contact_group_members enable row level security;
alter table public.contact_notes enable row level security;
alter table public.contact_followups enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_participants enable row level security;
alter table public.event_sources enable row level security;
alter table public.discovered_events enable row level security;
alter table public.saved_events enable row level security;
alter table public.followed_organizers enable row level security;
alter table public.study_resources enable row level security;
alter table public.pyq_papers_cache enable row level security;
alter table public.pyq_topic_stats enable row level security;
alter table public.study_plans enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.assistant_threads enable row level security;
alter table public.assistant_messages enable row level security;
alter table public.agent_runs enable row level security;
alter table public.job_queue enable row level security;
alter table public.audit_logs enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.app_releases enable row level security;

-- Explicit table grants (ensures PostgREST exposes tables cleanly)
grant usage on schema public to anon, authenticated;
grant select on public.academic_sources, public.academic_calendar_days, public.calendar_reconciliation_diffs,
  public.batch_slot_templates, public.curriculum_rows, public.campus_rooms,
  public.event_sources, public.discovered_events, public.study_resources,
  public.pyq_papers_cache, public.pyq_topic_stats, public.app_releases
  to anon, authenticated;

grant select, insert, update, delete on
  public.profiles, public.student_enrollments, public.student_academic_records,
  public.student_attendance_logs, public.academia_connections, public.academic_change_events,
  public.event_types, public.one_time_links, public.availability_rules, public.personal_events,
  public.contacts, public.contact_groups, public.contact_group_members, public.contact_notes,
  public.contact_followups, public.meetings, public.meeting_participants,
  public.saved_events, public.followed_organizers, public.study_plans,
  public.assistant_threads, public.assistant_messages, public.messages,
  public.notifications, public.push_subscriptions
  to authenticated;

grant select on public.knowledge_chunks, public.agent_runs, public.audit_logs to anon, authenticated;
grant insert on public.agent_runs, public.audit_logs to authenticated;
grant select on public.job_queue to authenticated;

-- =============================================================================
-- PUBLIC READ-ONLY REFERENCE POLICIES (verified non-private campus data)
-- =============================================================================
create policy "academic_sources_read" on public.academic_sources for select to anon, authenticated using (true);
create policy "academic_calendar_read" on public.academic_calendar_days for select to anon, authenticated using (true);
create policy "calendar_diffs_read" on public.calendar_reconciliation_diffs for select to anon, authenticated using (true);
create policy "batch_slots_read" on public.batch_slot_templates for select to anon, authenticated using (true);
create policy "curriculum_read" on public.curriculum_rows for select to anon, authenticated using (true);
create policy "campus_rooms_read" on public.campus_rooms for select to anon, authenticated using (true);
create policy "event_sources_read" on public.event_sources for select to anon, authenticated using (true);
create policy "discovered_events_read" on public.discovered_events for select to anon, authenticated using (verified = true);
create policy "study_resources_read" on public.study_resources for select to anon, authenticated using (is_active = true);
create policy "pyq_papers_read" on public.pyq_papers_cache for select to anon, authenticated using (true);
create policy "pyq_stats_read" on public.pyq_topic_stats for select to anon, authenticated using (true);
create policy "app_releases_read" on public.app_releases for select to anon, authenticated using (true);

-- Knowledge chunks: public chunks readable by all, private chunks only by owner
create policy "knowledge_chunks_read" on public.knowledge_chunks for select to anon, authenticated
  using (visibility = 'public' or (select auth.uid()) = owner_id);

-- =============================================================================
-- USER-OWNED POLICIES (strictly isolated with (select auth.uid()))
-- =============================================================================
create policy "profiles_select_own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "enrollments_all_own" on public.student_enrollments for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "academic_records_all_own" on public.student_academic_records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "attendance_logs_all_own" on public.student_attendance_logs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "academia_conn_all_own" on public.academia_connections for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "academic_changes_all_own" on public.academic_change_events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "event_types_select" on public.event_types for select to anon, authenticated
  using (visibility = 'public' and is_active = true or (select auth.uid()) = owner_id);
grant select on public.event_types to anon;
create policy "event_types_write_own" on public.event_types for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "event_types_update_own" on public.event_types for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "event_types_delete_own" on public.event_types for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "one_time_links_own" on public.one_time_links for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy "availability_rules_own" on public.availability_rules for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "personal_events_own" on public.personal_events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "contacts_own" on public.contacts for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "contact_groups_own" on public.contact_groups for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "contact_group_members_own" on public.contact_group_members for all to authenticated
  using (exists (select 1 from public.contact_groups g where g.id = group_id and g.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.contact_groups g where g.id = group_id and g.owner_id = (select auth.uid())));
create policy "contact_notes_own" on public.contact_notes for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "contact_followups_own" on public.contact_followups for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy "meetings_select_participant" on public.meetings for select to authenticated
  using (
    (select auth.uid()) = host_id
    or exists (select 1 from public.meeting_participants mp where mp.meeting_id = meetings.id and mp.user_id = (select auth.uid()))
  );
create policy "meetings_insert_host" on public.meetings for insert to authenticated with check ((select auth.uid()) = host_id);
create policy "meetings_update_host" on public.meetings for update to authenticated
  using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);
create policy "meetings_delete_host" on public.meetings for delete to authenticated using ((select auth.uid()) = host_id);

create policy "meeting_participants_select" on public.meeting_participants for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.meetings m where m.id = meeting_id and m.host_id = (select auth.uid()))
  );
create policy "meeting_participants_write" on public.meeting_participants for insert to authenticated
  with check (exists (select 1 from public.meetings m where m.id = meeting_id and m.host_id = (select auth.uid())));
create policy "meeting_participants_update" on public.meeting_participants for update to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.meetings m where m.id = meeting_id and m.host_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    or exists (select 1 from public.meetings m where m.id = meeting_id and m.host_id = (select auth.uid()))
  );
create policy "meeting_participants_delete" on public.meeting_participants for delete to authenticated
  using (exists (select 1 from public.meetings m where m.id = meeting_id and m.host_id = (select auth.uid())));

create policy "saved_events_own" on public.saved_events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "followed_organizers_own" on public.followed_organizers for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "study_plans_own" on public.study_plans for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "assistant_threads_own" on public.assistant_threads for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "assistant_messages_own" on public.assistant_messages for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "agent_runs_read" on public.agent_runs for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy "agent_runs_insert" on public.agent_runs for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "audit_logs_read_own" on public.audit_logs for select to authenticated
  using (actor_id = (select auth.uid()));
create policy "audit_logs_insert_own" on public.audit_logs for insert to authenticated
  with check (actor_id = (select auth.uid()));

create policy "job_queue_read_auth" on public.job_queue for select to authenticated using (true);

create policy "messages_select_own" on public.messages for select to authenticated
  using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
create policy "messages_insert_own" on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()));
create policy "messages_update_recipient" on public.messages for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

create policy "notifications_own" on public.notifications for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "push_subs_own" on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- =============================================================================
-- TRIGGERS: AUTO-PROFILE CREATION & UPDATED_AT
-- =============================================================================
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_handle text;
  candidate text;
  suffix int := 0;
begin
  base_handle := lower(regexp_replace(coalesce(split_part(new.email, '@', 1), 'student'), '[^a-z0-9]', '-', 'g'));
  base_handle := trim(both '-' from left(base_handle, 24));
  if length(base_handle) < 3 then base_handle := 'student'; end if;
  candidate := base_handle;
  while exists (select 1 from public.profiles where handle = candidate) loop
    suffix := suffix + 1;
    candidate := left(base_handle, 26) || '-' || suffix::text;
  end loop;

  insert into public.profiles (id, handle, full_name, email)
  values (
    new.id,
    candidate,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(coalesce(new.email, 'Student'), '@', 1)),
    new.email
  )
  on conflict (id) do nothing;

  -- Seed default availability (Mon-Sat 16:00-21:00 preferred + Sun 10:00-20:00)
  insert into public.availability_rules (user_id, day_of_week, start_time, end_time, rule_kind, label)
  values
    (new.id, 1, '16:00', '21:00', 'preferred', 'After-class meetings'),
    (new.id, 2, '16:00', '21:00', 'preferred', 'After-class meetings'),
    (new.id, 3, '16:00', '21:00', 'preferred', 'After-class meetings'),
    (new.id, 4, '16:00', '21:00', 'preferred', 'After-class meetings'),
    (new.id, 5, '16:00', '21:00', 'preferred', 'After-class meetings'),
    (new.id, 6, '10:00', '18:00', 'preferred', 'Weekend sync'),
    (new.id, 0, '10:00', '18:00', 'preferred', 'Weekend sync');

  -- Seed 2 starter event types so the booking page works immediately
  insert into public.event_types (owner_id, slug, title, description, duration_minutes, kind, max_attendees, location_type, location_value, color)
  values
    (new.id, 'quick-sync', '15 Min Campus Sync', 'Quick catch-up on classes, doubts, or plans at SRM KTR.', 15, 'one_on_one', 1, 'in_person', 'TP / Java Green / Online', '#0D9488'),
    (new.id, 'project-huddle', '45 Min Project Huddle', 'Deep work session with teammates or lab partners.', 45, 'group', 6, 'online', 'Google Meet / Library Discussion Room', '#EA580C');

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from PUBLIC, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger event_types_touch before update on public.event_types for each row execute function public.touch_updated_at();
create trigger personal_events_touch before update on public.personal_events for each row execute function public.touch_updated_at();
create trigger contacts_touch before update on public.contacts for each row execute function public.touch_updated_at();
create trigger meetings_touch before update on public.meetings for each row execute function public.touch_updated_at();

-- =============================================================================
-- PUBLIC BOOKING & AVAILABILITY RPCs (STRICTLY SCOPED — NEVER LEAK PRIVATE DATA)
-- =============================================================================
create or replace function public.get_public_booking_context(
  p_handle text,
  p_slug text default null,
  p_token text default null,
  p_range_start timestamptz default now(),
  p_range_end timestamptz default (now() + interval '14 days')
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile record;
  v_event_types jsonb;
  v_busy jsonb;
  v_rules jsonb;
  v_enrollments_count int;
begin
  select id, handle, full_name, avatar_url, campus, program, department, semester, batch, bio, timezone, pet_name, pet_theme
  into v_profile
  from public.profiles
  where handle = lower(trim(p_handle));

  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', et.id, 'slug', et.slug, 'title', et.title, 'description', et.description,
    'duration_minutes', et.duration_minutes, 'kind', et.kind, 'max_attendees', et.max_attendees,
    'location_type', et.location_type, 'location_value', et.location_value,
    'buffer_before_min', et.buffer_before_min, 'buffer_after_min', et.buffer_after_min,
    'min_notice_min', et.min_notice_min, 'daily_limit', et.daily_limit,
    'booking_window_days', et.booking_window_days, 'color', et.color,
    'invitee_questions', et.invitee_questions, 'visibility', et.visibility
  ) order by et.duration_minutes, et.title), '[]'::jsonb)
  into v_event_types
  from public.event_types et
  where et.owner_id = v_profile.id
    and et.is_active = true
    and (p_slug is null or et.slug = p_slug)
    and (
      et.visibility = 'public'
      or (p_token is not null and exists (
        select 1 from public.one_time_links otl
        where otl.event_type_id = et.id and otl.token = p_token and otl.used_at is null and otl.expires_at > now()
      ))
    );

  -- Only expose opaque busy intervals — NEVER titles, contacts, notes, or private records
  select coalesce(jsonb_agg(jsonb_build_object('starts_at', b.starts_at, 'ends_at', b.ends_at, 'reason_kind', b.reason_kind)), '[]'::jsonb)
  into v_busy
  from (
    select m.starts_at, m.ends_at, 'booked'::text as reason_kind
    from public.meetings m
    where m.host_id = v_profile.id
      and m.status in ('pending', 'confirmed')
      and m.ends_at > p_range_start and m.starts_at < p_range_end
    union all
    select pe.starts_at, pe.ends_at, 'busy'::text as reason_kind
    from public.personal_events pe
    where pe.user_id = v_profile.id
      and pe.is_protected = true
      and pe.ends_at > p_range_start and pe.starts_at < p_range_end
  ) b;

  select coalesce(jsonb_agg(jsonb_build_object(
    'day_of_week', ar.day_of_week, 'start_time', ar.start_time, 'end_time', ar.end_time, 'rule_kind', ar.rule_kind
  )), '[]'::jsonb)
  into v_rules
  from public.availability_rules ar
  where ar.user_id = v_profile.id and ar.is_active = true;

  select count(*) into v_enrollments_count
  from public.student_enrollments se
  where se.user_id = v_profile.id and se.is_active = true;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'event_types', v_event_types,
    'busy_intervals', v_busy,
    'availability_rules', v_rules,
    'academic_timetable_connected', v_enrollments_count > 0
  );
end;
$$;

grant execute on function public.get_public_booking_context(text, text, text, timestamptz, timestamptz) to anon, authenticated;

-- Atomic guest booking RPC with DB-level double-booking protection
create or replace function public.book_public_meeting(
  p_handle text,
  p_slug text,
  p_starts_at timestamptz,
  p_guest_name text,
  p_guest_email text,
  p_answers jsonb default '{}'::jsonb,
  p_token text default null,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host record;
  v_et record;
  v_ends_at timestamptz;
  v_otl record;
  v_meeting_id uuid;
  v_contact_id uuid;
  v_daily_count int;
  v_overlap boolean;
begin
  if length(trim(coalesce(p_guest_name, ''))) < 2 then
    return jsonb_build_object('error', 'Guest name is required');
  end if;
  if p_starts_at < now() then
    return jsonb_build_object('error', 'Cannot book a slot in the past');
  end if;

  select id, handle, full_name into v_host
  from public.profiles where handle = lower(trim(p_handle));
  if not found then
    return jsonb_build_object('error', 'Host not found');
  end if;

  select * into v_et
  from public.event_types
  where owner_id = v_host.id and slug = p_slug and is_active = true;
  if not found then
    return jsonb_build_object('error', 'Event type not found');
  end if;

  -- Check visibility / one-time link
  if v_et.visibility = 'private' or p_token is not null then
    select * into v_otl
    from public.one_time_links
    where event_type_id = v_et.id and token = p_token and used_at is null and expires_at > now()
    for update;
    if not found then
      return jsonb_build_object('error', 'Invalid or already used booking link');
    end if;
  end if;

  -- Enforce minimum notice
  if p_starts_at < (now() + make_interval(mins => v_et.min_notice_min)) then
    return jsonb_build_object('error', 'This slot violates the minimum scheduling notice');
  end if;

  v_ends_at := p_starts_at + make_interval(mins => v_et.duration_minutes);

  -- Enforce daily booking limit
  if v_et.daily_limit is not null then
    select count(*) into v_daily_count
    from public.meetings
    where event_type_id = v_et.id
      and status in ('pending','confirmed')
      and (starts_at at time zone 'Asia/Kolkata')::date = (p_starts_at at time zone 'Asia/Kolkata')::date;
    if v_daily_count >= v_et.daily_limit then
      return jsonb_build_object('error', 'Daily booking limit reached for this event type');
    end if;
  end if;

  -- Check buffer overlap with existing meetings or protected personal events
  select exists (
    select 1 from public.meetings m
    where m.host_id = v_host.id
      and m.status in ('pending','confirmed')
      and m.time_range && tstzrange(
        p_starts_at - make_interval(mins => v_et.buffer_before_min),
        v_ends_at + make_interval(mins => v_et.buffer_after_min),
        '[)'
      )
      and (v_et.kind <> 'group' or m.event_type_id <> v_et.id or m.starts_at <> p_starts_at)
  ) or exists (
    select 1 from public.personal_events pe
    where pe.user_id = v_host.id
      and pe.is_protected = true
      and tstzrange(pe.starts_at, pe.ends_at, '[)') && tstzrange(p_starts_at, v_ends_at, '[)')
  ) into v_overlap;

  if v_overlap then
    return jsonb_build_object('error', 'Selected time slot is no longer available');
  end if;

  begin
    insert into public.meetings (
      event_type_id, host_id, title, description, location, meeting_kind,
      status, starts_at, ends_at, max_attendees, guest_name, guest_email,
      invitee_answers, meeting_notes, source_link_token
    ) values (
      v_et.id, v_host.id, v_et.title || ' · ' || trim(p_guest_name), v_et.description,
      v_et.location_value, v_et.kind, 'confirmed', p_starts_at, v_ends_at,
      v_et.max_attendees, trim(p_guest_name), nullif(lower(trim(coalesce(p_guest_email,''))), ''),
      coalesce(p_answers, '{}'::jsonb), coalesce(p_notes, ''), p_token
    ) returning id into v_meeting_id;
  exception when exclusion_violation then
    return jsonb_build_object('error', 'Slot just got booked by someone else — please pick another time');
  end;

  -- Upsert host contact record (from authorized booking info only)
  if nullif(lower(trim(coalesce(p_guest_email,''))), '') is not null then
    select id into v_contact_id from public.contacts
    where owner_id = v_host.id and lower(email) = lower(trim(p_guest_email)) limit 1;
  end if;
  if v_contact_id is null then
    insert into public.contacts (owner_id, full_name, email, relationship_category, last_interaction_at)
    values (v_host.id, trim(p_guest_name), nullif(lower(trim(coalesce(p_guest_email,''))), ''), 'other', now())
    returning id into v_contact_id;
  else
    update public.contacts set last_interaction_at = now(), updated_at = now() where id = v_contact_id;
  end if;

  insert into public.meeting_participants (meeting_id, contact_id, name, email, role, rsvp_status, responded_at)
  values (v_meeting_id, v_contact_id, trim(p_guest_name), nullif(lower(trim(coalesce(p_guest_email,''))), ''), 'guest', 'accepted', now());

  if v_otl.id is not null then
    update public.one_time_links set used_at = now(), used_by_email = nullif(lower(trim(coalesce(p_guest_email,''))), '') where id = v_otl.id;
  end if;

  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  values (
    v_host.id, 'meeting_booked',
    'New booking: ' || trim(p_guest_name),
    v_et.title || ' scheduled for ' || to_char(p_starts_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST',
    '/meetings?id=' || v_meeting_id::text,
    'meeting-booked-' || v_meeting_id::text
  ) on conflict (dedup_key) do nothing;

  insert into public.audit_logs (actor_kind, action, resource_type, resource_id, metadata)
  values ('guest', 'meeting.booked_public', 'meeting', v_meeting_id::text,
          jsonb_build_object('host_id', v_host.id, 'event_type_slug', v_et.slug, 'starts_at', p_starts_at));

  return jsonb_build_object(
    'ok', true,
    'meeting_id', v_meeting_id,
    'title', v_et.title,
    'host_name', v_host.full_name,
    'starts_at', p_starts_at,
    'ends_at', v_ends_at,
    'location', v_et.location_value
  );
end;
$$;

grant execute on function public.book_public_meeting(text, text, timestamptz, text, text, jsonb, text, text) to anon, authenticated;

-- Hybrid RAG Search RPC (combining PostgreSQL FTS + pgvector cosine similarity with RRF)
create or replace function public.search_knowledge_hybrid(
  p_query text,
  p_embedding extensions.vector(384),
  p_match_count int default 8,
  p_owner_id uuid default null
)
returns table (
  id uuid,
  source_type text,
  source_id text,
  source_url text,
  title text,
  content text,
  metadata jsonb,
  verified_at timestamptz,
  score double precision
)
language sql
security invoker
set search_path = ''
as $$
  with fts as (
    select kc.id,
           row_number() over (order by ts_rank_cd(kc.tsv, websearch_to_tsquery('english', p_query)) desc) as rank_ix
    from public.knowledge_chunks kc
    where (kc.visibility = 'public' or kc.owner_id = coalesce(p_owner_id, (select auth.uid())))
      and kc.tsv @@ websearch_to_tsquery('english', p_query)
    limit 20
  ),
  vec as (
    select kc.id,
           row_number() over (order by kc.embedding operator(extensions.<=>) p_embedding) as rank_ix
    from public.knowledge_chunks kc
    where (kc.visibility = 'public' or kc.owner_id = coalesce(p_owner_id, (select auth.uid())))
      and kc.embedding is not null
    limit 20
  ),
  combined as (
    select coalesce(fts.id, vec.id) as id,
           coalesce(1.0 / (60 + fts.rank_ix), 0.0) + coalesce(1.0 / (60 + vec.rank_ix), 0.0) as rrf_score
    from fts
    full outer join vec on fts.id = vec.id
  )
  select kc.id, kc.source_type, kc.source_id, kc.source_url, kc.title, kc.content,
         kc.metadata, kc.verified_at, combined.rrf_score as score
  from combined
  join public.knowledge_chunks kc on kc.id = combined.id
  order by combined.rrf_score desc
  limit greatest(1, least(p_match_count, 20));
$$;

grant execute on function public.search_knowledge_hybrid(text, extensions.vector, int, uuid) to anon, authenticated;

-- Durable job queue atomic claim helper (SKIP LOCKED)
create or replace function private.claim_next_job(p_worker_id text)
returns setof public.job_queue
language sql
security definer
set search_path = ''
as $$
  update public.job_queue
  set status = 'processing',
      worker_id = p_worker_id,
      attempts = attempts + 1,
      updated_at = now()
  where id = (
    select id from public.job_queue
    where status = 'pending' and run_after <= now()
    order by run_after asc, id asc
    limit 1
    for update skip locked
  )
  returning *;
$$;

revoke execute on function private.claim_next_job(text) from PUBLIC, anon, authenticated;

-- Enable Realtime selectively for notifications, meetings, messages, agent_runs
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.meetings;
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.agent_runs;

-- Schedule lightweight SQL-native maintenance cron jobs via pg_cron
select cron.schedule(
  'cadence-expire-events-daily',
  '30 1 * * *',
  $$update public.discovered_events set status = 'expired' where status = 'upcoming' and registration_deadline < now() and ends_at < now();$$
);

select cron.schedule(
  'cadence-enqueue-daily-agents',
  '0 2 * * *',
  $$insert into public.job_queue (job_type, payload) values
    ('event_discovery_daily', '{"scope":"all","trigger":"pg_cron"}'::jsonb),
    ('academic_sync_check', '{"trigger":"pg_cron"}'::jsonb),
    ('rag_reindex_daily', '{"trigger":"pg_cron"}'::jsonb);$$
);

select cron.schedule(
  'cadence-enqueue-academia-evening',
  '0 13 * * *',
  $$insert into public.job_queue (job_type, payload) values
    ('academic_sync_check', '{"trigger":"pg_cron_evening"}'::jsonb);$$
);
