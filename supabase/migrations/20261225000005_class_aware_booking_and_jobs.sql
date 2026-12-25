-- Cadence SRM — Public booking respects classes and blocked hours; background jobs actually finish.

-- Classes for one student, worked out from day order, batch, and slot. Same rules as
-- deriveClassesForDate in packages/shared/src/calendar.ts.
create or replace function private.class_intervals(p_user_id uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct
    (d.date + t.start_time) at time zone 'Asia/Kolkata',
    (d.date + t.end_time) at time zone 'Asia/Kolkata'
  from public.profiles p
  join public.academic_calendar_days d
    on d.date between (p_from at time zone 'Asia/Kolkata')::date and (p_to at time zone 'Asia/Kolkata')::date
   and d.status = 'day_order_listed'
   and d.day_order is not null
  join public.batch_slot_templates t
    on t.batch = p.batch and t.day_order = d.day_order
  join public.student_enrollments e
    on e.user_id = p.id and e.is_active = true and (e.term = '' or e.term = d.term)
  where p.id = p_user_id
    and exists (
      select 1
      from unnest(t.slots) as slot
      where upper(slot) = any (regexp_split_to_array(upper(e.slot_label), '[\s/+,-]+'))
    )
    and (d.date + t.end_time) at time zone 'Asia/Kolkata' > p_from
    and (d.date + t.start_time) at time zone 'Asia/Kolkata' < p_to;
$$;

revoke execute on function private.class_intervals(uuid, timestamptz, timestamptz) from PUBLIC, anon, authenticated;

-- Wrap the existing function so its privacy rules stay in one place.
alter function public.get_public_booking_context(text, text, text, timestamptz, timestamptz)
  rename to booking_context_without_classes;
alter function public.booking_context_without_classes(text, text, text, timestamptz, timestamptz)
  set schema private;
revoke execute on function private.booking_context_without_classes(text, text, text, timestamptz, timestamptz)
  from PUBLIC, anon, authenticated;

create or replace function public.get_public_booking_context(
  p_handle text,
  p_slug text default null,
  p_token text default null,
  p_range_start timestamptz default now(),
  p_range_end timestamptz default (now() + interval '14 days')
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_context jsonb;
  v_classes jsonb;
  v_user_id uuid;
  v_batch int;
  -- Guests call this without signing in, so cap how much of a schedule one call reveals.
  v_range_end timestamptz := least(p_range_end, p_range_start + interval '45 days');
begin
  v_context := private.booking_context_without_classes(p_handle, p_slug, p_token, p_range_start, v_range_end);
  if v_context ? 'error' then
    return v_context;
  end if;

  v_user_id := (v_context -> 'profile' ->> 'id')::uuid;
  v_batch := (v_context -> 'profile' ->> 'batch')::int;

  -- Times only. Never the course, room, or faculty.
  select coalesce(jsonb_agg(jsonb_build_object('starts_at', c.starts_at, 'ends_at', c.ends_at, 'reason_kind', 'busy')), '[]'::jsonb)
  into v_classes
  from private.class_intervals(v_user_id, p_range_start, v_range_end) c;

  return v_context || jsonb_build_object(
    'busy_intervals', (v_context -> 'busy_intervals') || v_classes,
    -- Without a batch the classes cannot be placed, so the timetable is not usable yet.
    'academic_timetable_connected', (v_context ->> 'academic_timetable_connected')::boolean and v_batch is not null,
    'classes_included', true
  );
end;
$$;

revoke execute on function public.get_public_booking_context(text, text, text, timestamptz, timestamptz) from PUBLIC;
grant execute on function public.get_public_booking_context(text, text, text, timestamptz, timestamptz) to anon, authenticated;

-- Replaces the earlier version, which failed on every booking made without a one-time link:
-- it read a record that was never assigned.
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
  v_otl_id uuid;
  v_local_start timestamp;
  v_local_end timestamp;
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
    select id into v_otl_id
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

  -- Same buffers the booking page uses, so a slot it hides cannot be booked by calling this directly.
  v_overlap := v_overlap or exists (
    select 1 from private.class_intervals(
      v_host.id,
      p_starts_at - make_interval(mins => v_et.buffer_before_min),
      v_ends_at + make_interval(mins => v_et.buffer_after_min)
    )
  );

  v_local_start := (p_starts_at - make_interval(mins => v_et.buffer_before_min)) at time zone 'Asia/Kolkata';
  v_local_end := (v_ends_at + make_interval(mins => v_et.buffer_after_min)) at time zone 'Asia/Kolkata';
  v_overlap := v_overlap or exists (
    select 1 from public.availability_rules ar
    where ar.user_id = v_host.id
      and ar.is_active = true
      and ar.rule_kind <> 'preferred'
      and ar.day_of_week = extract(dow from p_starts_at at time zone 'Asia/Kolkata')::int
      and v_local_start < (p_starts_at at time zone 'Asia/Kolkata')::date + ar.end_time
      and v_local_end > (p_starts_at at time zone 'Asia/Kolkata')::date + ar.start_time
  );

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

  if v_otl_id is not null then
    update public.one_time_links set used_at = now(), used_by_email = nullif(lower(trim(coalesce(p_guest_email,''))), '') where id = v_otl_id;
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

revoke execute on function public.book_public_meeting(text, text, timestamptz, text, text, jsonb, text, text) from PUBLIC;
grant execute on function public.book_public_meeting(text, text, timestamptz, text, text, jsonb, text, text) to anon, authenticated;

-- Service role only: lets the job runner claim work without two runners taking the same job.
create or replace function public.claim_job(p_worker_id text)
returns setof public.job_queue
language sql
security definer
set search_path = ''
as $$
  select * from private.claim_next_job(p_worker_id);
$$;

revoke execute on function public.claim_job(text) from PUBLIC, anon, authenticated;
grant execute on function public.claim_job(text) to service_role;

-- These two job types never had a worker and only piled up: portal pages are copied in by the
-- student, and knowledge chunks are written by the seed.
select cron.unschedule(jobid)
from cron.job
where jobname in ('cadence-enqueue-academia-evening', 'cadence-enqueue-daily-agents');
select cron.schedule(
  'cadence-enqueue-daily-agents',
  '0 2 * * *',
  $$insert into public.job_queue (job_type, payload) values
    ('event_discovery_daily', '{"scope":"all","trigger":"pg_cron"}'::jsonb);$$
);
update public.job_queue
set status = 'completed', last_error = 'retired job type', updated_at = now()
where status = 'pending' and job_type in ('academic_sync_check', 'rag_reindex_daily');

-- The meetings and meeting_participants policies looked each other up, so Postgres stopped every
-- signed-in read with "infinite recursion detected in policy". This check skips row rules inside.
create or replace function private.is_meeting_host(p_meeting_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.meetings m where m.id = p_meeting_id and m.host_id = (select auth.uid())
  );
$$;
revoke execute on function private.is_meeting_host(uuid) from PUBLIC, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_meeting_host(uuid) to authenticated;

drop policy "meeting_participants_select" on public.meeting_participants;
create policy "meeting_participants_select" on public.meeting_participants for select to authenticated
  using (user_id = (select auth.uid()) or private.is_meeting_host(meeting_id));
drop policy "meeting_participants_write" on public.meeting_participants;
create policy "meeting_participants_write" on public.meeting_participants for insert to authenticated
  with check (private.is_meeting_host(meeting_id));
drop policy "meeting_participants_update" on public.meeting_participants;
create policy "meeting_participants_update" on public.meeting_participants for update to authenticated
  using (user_id = (select auth.uid()) or private.is_meeting_host(meeting_id))
  with check (user_id = (select auth.uid()) or private.is_meeting_host(meeting_id));
drop policy "meeting_participants_delete" on public.meeting_participants;
create policy "meeting_participants_delete" on public.meeting_participants for delete to authenticated
  using (private.is_meeting_host(meeting_id));

-- A guest may only answer the invite. If they could change meeting_id or role, they could move their
-- own row onto another meeting and read it.
revoke update on public.meeting_participants from anon, authenticated;
grant update (rsvp_status, responded_at) on public.meeting_participants to authenticated;
