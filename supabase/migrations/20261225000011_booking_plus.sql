-- Cadence SRM: guests can move or cancel a booking, hosts can approve, days off, seats, and time polls.

alter table public.event_types add column if not exists requires_approval boolean not null default false;

alter table public.meetings
  -- Whoever holds this token can see, move or cancel the booking. The guest gets it once, in their link.
  add column if not exists manage_token text not null default replace(gen_random_uuid()::text, '-', ''),
  add column if not exists guest_user_id uuid references auth.users(id) on delete set null,
  add column if not exists cancelled_by text check (cancelled_by in ('host', 'guest')),
  add column if not exists no_show boolean not null default false,
  -- How we may email the guest: 'full' to a signed-in guest's own confirmed address, 'plain' (fixed words only) to an
  -- address someone typed, null for never. Only the booking functions set these two.
  add column if not exists guest_mail text check (guest_mail in ('plain', 'full')),
  add column if not exists guest_mails integer not null default 0;
create unique index if not exists meetings_manage_token_idx on public.meetings (manage_token);
create index if not exists meetings_guest_user_idx on public.meetings (guest_user_id, starts_at) where guest_user_id is not null;

-- One date that differs from the weekly hours: a day off, or other hours.
create table if not exists public.availability_dates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  kind text not null default 'off' check (kind in ('off', 'hours')),
  start_time time,
  end_time time,
  label text check (length(label) <= 120),
  created_at timestamptz not null default now(),
  unique (user_id, date),
  check (kind = 'off' or (start_time is not null and end_time is not null and start_time < end_time))
);
alter table public.availability_dates enable row level security;
drop policy if exists availability_dates_own on public.availability_dates;
create policy availability_dates_own on public.availability_dates for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.availability_dates from anon;
grant select, insert, update, delete on public.availability_dates to authenticated;

-- Why a start time cannot be booked, or null when it can. Every way of booking or moving asks this.
create or replace function private.slot_problem(p_et public.event_types, p_starts_at timestamptz, p_ignore uuid default null)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ends_at timestamptz := p_starts_at + make_interval(mins => p_et.duration_minutes);
  v_from timestamptz := p_starts_at - make_interval(mins => p_et.buffer_before_min);
  v_to timestamptz := v_ends_at + make_interval(mins => p_et.buffer_after_min);
  v_day date := (p_starts_at at time zone 'Asia/Kolkata')::date;
  v_start timestamp := p_starts_at at time zone 'Asia/Kolkata';
  v_end timestamp := v_ends_at at time zone 'Asia/Kolkata';
  v_dow int := extract(dow from p_starts_at at time zone 'Asia/Kolkata')::int;
  v_date record;
  v_count int;
begin
  if p_starts_at < now() then
    return 'Cannot book a slot in the past';
  end if;
  if p_starts_at < now() + make_interval(mins => p_et.min_notice_min) then
    return 'This slot violates the minimum scheduling notice';
  end if;
  if v_day > (now() at time zone 'Asia/Kolkata')::date + p_et.booking_window_days then
    return 'This day is too far ahead to book';
  end if;

  select * into v_date from public.availability_dates where user_id = p_et.owner_id and date = v_day;
  if found then
    if v_date.kind = 'off' then
      return 'This day is not open for bookings';
    end if;
    if v_start < v_day + v_date.start_time or v_end > v_day + v_date.end_time then
      return 'Selected time slot is no longer available';
    end if;
  elsif exists (
    select 1 from public.availability_rules r
    where r.user_id = p_et.owner_id and r.is_active and r.rule_kind = 'preferred' and r.day_of_week = v_dow
  ) then
    if not exists (
      select 1 from public.availability_rules r
      where r.user_id = p_et.owner_id and r.is_active and r.rule_kind = 'preferred' and r.day_of_week = v_dow
        and v_start >= v_day + r.start_time and v_end <= v_day + r.end_time
    ) then
      return 'Selected time slot is no longer available';
    end if;
  elsif v_start < v_day + time '08:00' or v_end > v_day + time '21:00' then
    return 'Selected time slot is no longer available';
  end if;

  if p_et.daily_limit is not null then
    select count(*) into v_count
    from public.meetings m
    where m.event_type_id = p_et.id and m.host_id = p_et.owner_id and m.status in ('pending', 'confirmed') and m.id is distinct from p_ignore
      and (m.starts_at at time zone 'Asia/Kolkata')::date = v_day;
    if v_count >= p_et.daily_limit then
      return 'Daily booking limit reached for this event type';
    end if;
  end if;

  if p_et.kind = 'group' then
    select count(*) into v_count
    from public.meetings m
    where m.event_type_id = p_et.id and m.host_id = p_et.owner_id and m.starts_at = p_starts_at and m.status in ('pending', 'confirmed') and m.id is distinct from p_ignore;
    if v_count >= p_et.max_attendees then
      return 'All seats for this time are taken';
    end if;
  end if;

  if exists (
    select 1 from public.meetings m
    where m.host_id = p_et.owner_id and m.status in ('pending', 'confirmed') and m.id is distinct from p_ignore
      and m.time_range && tstzrange(v_from, v_to, '[)')
      and not (p_et.kind = 'group' and m.event_type_id is not distinct from p_et.id and m.starts_at = p_starts_at)
  ) or exists (
    select 1 from public.personal_events pe
    where pe.user_id = p_et.owner_id and pe.is_protected
      and tstzrange(pe.starts_at, pe.ends_at, '[)') && tstzrange(v_from, v_to, '[)')
  ) or exists (
    select 1 from private.class_intervals(p_et.owner_id, v_from, v_to)
  ) or exists (
    select 1 from public.availability_rules r
    where r.user_id = p_et.owner_id and r.is_active and r.rule_kind <> 'preferred' and r.day_of_week = v_dow
      and (v_from at time zone 'Asia/Kolkata') < v_day + r.end_time
      and (v_to at time zone 'Asia/Kolkata') > v_day + r.start_time
  ) then
    return 'Selected time slot is no longer available';
  end if;
  return null;
end;
$$;
revoke execute on function private.slot_problem(public.event_types, timestamptz, uuid) from PUBLIC, anon, authenticated;

-- Everything a booking page needs. Busy times only, never what they are.
create or replace function public.booking_page(
  p_handle text,
  p_slug text default null,
  p_token text default null,
  p_manage text default null,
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
  v_context jsonb := public.get_public_booking_context(p_handle, null, null, p_range_start, p_range_end);
  v_user uuid;
  v_end timestamptz := least(p_range_end, p_range_start + interval '45 days');
  v_managed public.meetings;
  v_et public.event_types;
  v_types jsonb;
  v_booked jsonb;
  v_seats jsonb := '[]'::jsonb;
  v_full jsonb := '[]'::jsonb;
begin
  if v_context ? 'error' then
    return v_context;
  end if;
  v_user := (v_context -> 'profile' ->> 'id')::uuid;
  if p_manage is not null then
    select * into v_managed from public.meetings where manage_token = p_manage and host_id = v_user;
  end if;

  if p_slug is not null then
    select * into v_et from public.event_types et
    where et.owner_id = v_user and et.slug = p_slug
      and (et.id is not distinct from v_managed.event_type_id or (et.is_active and (
        et.visibility in ('public', 'unlisted')
        or exists (
          select 1 from public.one_time_links l
          where l.event_type_id = et.id and l.token = p_token and l.used_at is null and l.expires_at > now()
        ))));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', et.id, 'slug', et.slug, 'title', et.title, 'description', et.description,
    'duration_minutes', et.duration_minutes, 'kind', et.kind, 'max_attendees', et.max_attendees,
    'location_type', et.location_type, 'location_value', et.location_value,
    'buffer_before_min', et.buffer_before_min, 'buffer_after_min', et.buffer_after_min,
    'min_notice_min', et.min_notice_min, 'daily_limit', et.daily_limit,
    'booking_window_days', et.booking_window_days, 'color', et.color,
    'invitee_questions', et.invitee_questions, 'visibility', et.visibility,
    'requires_approval', et.requires_approval
  ) order by et.duration_minutes, et.title), '[]'::jsonb)
  into v_types
  from public.event_types et
  where et.owner_id = v_user
    and case when p_slug is null then et.is_active and et.visibility = 'public' else et.id = v_et.id end;

  if v_et.kind = 'group' then
    select coalesce(jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'seats_left', v_et.max_attendees - s.n)), '[]'::jsonb)
    into v_seats
    from (
      select m.starts_at, count(*)::int as n from public.meetings m
      where m.event_type_id = v_et.id and m.host_id = v_user and m.status in ('pending', 'confirmed') and m.id is distinct from v_managed.id
        and m.ends_at > p_range_start and m.starts_at < v_end
      group by m.starts_at
    ) s
    where s.n < v_et.max_attendees;
  end if;

  -- A group session with seats left is not busy at its own start time; the page handles that from "seats".
  select coalesce(jsonb_agg(jsonb_build_object(
    'starts_at', m.starts_at, 'ends_at', m.ends_at, 'reason_kind', 'booked',
    'same_session', v_et.kind = 'group' and m.event_type_id is not distinct from v_et.id
  )), '[]'::jsonb)
  into v_booked
  from public.meetings m
  where m.host_id = v_user and m.status in ('pending', 'confirmed') and m.id is distinct from v_managed.id
    and m.ends_at > p_range_start and m.starts_at < v_end;

  if v_et.daily_limit is not null then
    select coalesce(jsonb_agg(d.day), '[]'::jsonb) into v_full
    from (
      select (m.starts_at at time zone 'Asia/Kolkata')::date as day from public.meetings m
      where m.event_type_id = v_et.id and m.host_id = v_user and m.status in ('pending', 'confirmed') and m.id is distinct from v_managed.id
        and m.ends_at > p_range_start and m.starts_at < v_end
      group by 1 having count(*) >= v_et.daily_limit
    ) d;
  end if;

  return v_context || jsonb_build_object(
    'event_types', v_types,
    'busy_intervals', v_booked || coalesce((
      select jsonb_agg(b) from jsonb_array_elements(v_context -> 'busy_intervals') b where b ->> 'reason_kind' <> 'booked'
    ), '[]'::jsonb),
    'seats', v_seats,
    'full_dates', v_full,
    'date_overrides', coalesce((
      select jsonb_agg(jsonb_build_object('date', a.date, 'kind', a.kind, 'start_time', a.start_time, 'end_time', a.end_time))
      from public.availability_dates a
      where a.user_id = v_user
        and a.date between (p_range_start at time zone 'Asia/Kolkata')::date and (v_end at time zone 'Asia/Kolkata')::date
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.booking_page(text, text, text, text, timestamptz, timestamptz) from PUBLIC;
grant execute on function public.booking_page(text, text, text, text, timestamptz, timestamptz) to anon, authenticated;

-- Every booking email of the last day. Kept apart from meetings, so deleting or editing a meeting does not reset the count.
create table if not exists private.booking_mails (
  recipient text not null,
  host_id uuid not null,
  sent_at timestamptz not null default now()
);
create index if not exists booking_mails_recipient_idx on private.booking_mails (recipient);
create index if not exists booking_mails_host_idx on private.booking_mails (host_id);
alter table private.booking_mails enable row level security;
revoke all on private.booking_mails from PUBLIC, anon, authenticated;

-- A stranger can type anyone's address, so one address gets few emails a day and one host causes few. True counts as sent.
create or replace function private.take_mail_quota(p_recipient text, p_host uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('booking-mail-host:' || p_host::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('booking-mail-to:' || lower(p_recipient), 0));
  delete from private.booking_mails where sent_at < now() - interval '1 day';
  if (select count(*) from private.booking_mails where recipient = lower(p_recipient)) >= 8
    or (select count(*) from private.booking_mails where host_id = p_host) >= 60 then
    return false;
  end if;
  insert into private.booking_mails (recipient, host_id) values (lower(p_recipient), p_host);
  return true;
end;
$$;
revoke execute on function private.take_mail_quota(text, uuid) from PUBLIC, anon, authenticated;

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
  v_et public.event_types;
  v_otl_id uuid;
  v_meeting public.meetings;
  v_contact_id uuid;
  v_problem text;
  v_question jsonb;
  v_answers jsonb := '{}'::jsonb;
  v_answer text;
  v_name text := left(trim(coalesce(p_guest_name, '')), 120);
  v_email text := nullif(lower(trim(coalesce(p_guest_email, ''))), '');
  v_mail text;
begin
  if length(v_name) < 2 then
    return jsonb_build_object('error', 'Guest name is required');
  end if;

  -- Locking the host makes bookings for one person run one after another, so seats and limits cannot be passed.
  select id, handle, full_name into v_host
  from public.profiles where handle = lower(trim(p_handle)) for update;
  if not found then
    return jsonb_build_object('error', 'Host not found');
  end if;

  select * into v_et
  from public.event_types
  where owner_id = v_host.id and slug = p_slug and is_active = true;
  if not found then
    return jsonb_build_object('error', 'Event type not found');
  end if;

  if v_et.visibility = 'private' or p_token is not null then
    select id into v_otl_id
    from public.one_time_links
    where event_type_id = v_et.id and token = p_token and used_at is null and expires_at > now()
    for update;
    if not found then
      return jsonb_build_object('error', 'Invalid or already used booking link');
    end if;
  end if;

  -- Answers are kept under the question's own words, so they still make sense if the question changes later.
  for v_question in select * from jsonb_array_elements(case when jsonb_typeof(v_et.invitee_questions) = 'array' then v_et.invitee_questions else '[]'::jsonb end) loop
    v_answer := left(trim(coalesce(p_answers ->> (v_question ->> 'id'), '')), 1000);
    if v_answer <> '' then
      v_answers := v_answers || jsonb_build_object(v_question ->> 'label', v_answer);
    elsif coalesce((v_question ->> 'required')::boolean, false) then
      return jsonb_build_object('error', 'Please answer: ' || (v_question ->> 'label'));
    end if;
  end loop;
  if trim(coalesce(p_notes, '')) <> '' then
    v_answers := v_answers || jsonb_build_object('What it is about', left(trim(p_notes), 1000));
  end if;

  v_problem := private.slot_problem(v_et, p_starts_at);
  if v_problem is not null then
    return jsonb_build_object('error', v_problem);
  end if;

  begin
    insert into public.meetings (
      event_type_id, host_id, title, description, location, meeting_kind,
      status, starts_at, ends_at, max_attendees, guest_name, guest_email,
      invitee_answers, source_link_token, guest_user_id
    ) values (
      v_et.id, v_host.id, v_et.title || ' · ' || v_name, v_et.description,
      v_et.location_value, v_et.kind, case when v_et.requires_approval then 'pending' else 'confirmed' end,
      p_starts_at, p_starts_at + make_interval(mins => v_et.duration_minutes),
      v_et.max_attendees, v_name, v_email, v_answers, p_token, nullif(auth.uid(), v_host.id)
    ) returning * into v_meeting;
  exception when exclusion_violation then
    return jsonb_build_object('error', 'Someone else just booked that time. Please pick another.');
  end;

  if v_email is not null and private.take_mail_quota(v_email, v_host.id) then
    v_mail := case when exists (
      select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = v_email and u.email_confirmed_at is not null
    ) then 'full' else 'plain' end;
    update public.meetings set guest_mail = v_mail, guest_mails = 1 where id = v_meeting.id;
  end if;

  if v_email is not null then
    select id into v_contact_id from public.contacts
    where owner_id = v_host.id and lower(email) = v_email limit 1;
  end if;
  if v_contact_id is null then
    insert into public.contacts (owner_id, full_name, email, relationship_category, last_interaction_at)
    values (v_host.id, v_name, v_email, 'other', now())
    returning id into v_contact_id;
  else
    update public.contacts set last_interaction_at = now(), updated_at = now() where id = v_contact_id;
  end if;

  insert into public.meeting_participants (meeting_id, contact_id, name, email, role, rsvp_status, responded_at)
  values (v_meeting.id, v_contact_id, v_name, v_email, 'guest', 'accepted', now());

  if v_otl_id is not null then
    update public.one_time_links set used_at = now(), used_by_email = v_email where id = v_otl_id;
  end if;

  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  values (
    v_host.id, 'meeting_booked',
    case when v_et.requires_approval then 'Asks to meet: ' else 'New booking: ' end || v_name,
    v_et.title || case when v_et.requires_approval then ' on ' else ' scheduled for ' end
      || to_char(p_starts_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST',
    '/meetings?id=' || v_meeting.id::text,
    'meeting-booked-' || v_meeting.id::text
  ) on conflict (dedup_key) do nothing;

  insert into public.audit_logs (actor_kind, action, resource_type, resource_id, metadata)
  values ('guest', 'meeting.booked_public', 'meeting', v_meeting.id::text,
          jsonb_build_object('host_id', v_host.id, 'event_type_slug', v_et.slug, 'starts_at', p_starts_at));

  return jsonb_build_object(
    'ok', true,
    'meeting_id', v_meeting.id,
    'manage_token', v_meeting.manage_token,
    'status', v_meeting.status,
    'title', v_et.title,
    'host_name', v_host.full_name,
    'starts_at', v_meeting.starts_at,
    'ends_at', v_meeting.ends_at,
    'location', v_et.location_value,
    'guest_mail', v_mail
  );
end;
$$;

-- What a guest may see about their own booking. Never the host's notes.
create or replace function private.booking_for_guest(p_meeting public.meetings)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'meeting_id', p_meeting.id,
    'manage_token', p_meeting.manage_token,
    'title', coalesce(et.title, split_part(p_meeting.title, ' · ', 1)),
    'host_name', p.full_name, 'handle', p.handle, 'slug', et.slug,
    'guest_name', p_meeting.guest_name,
    'starts_at', p_meeting.starts_at, 'ends_at', p_meeting.ends_at,
    'location', p_meeting.location, 'status', p_meeting.status,
    'reason', p_meeting.cancellation_reason, 'cancelled_by', p_meeting.cancelled_by,
    'can_cancel', p_meeting.status in ('pending', 'confirmed') and p_meeting.starts_at > now(),
    'can_move', p_meeting.status in ('pending', 'confirmed') and p_meeting.starts_at > now() and et.id is not null
  )
  from public.profiles p
  left join public.event_types et on et.id = p_meeting.event_type_id
  where p.id = p_meeting.host_id;
$$;
revoke execute on function private.booking_for_guest(public.meetings) from PUBLIC, anon, authenticated;

create or replace function public.get_managed_booking(p_manage text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.booking_for_guest(m) from public.meetings m where m.manage_token = p_manage;
$$;

create or replace function public.cancel_managed_booking(p_manage text, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.meetings;
begin
  update public.meetings
  set status = 'cancelled', cancelled_by = 'guest', cancellation_reason = nullif(left(trim(coalesce(p_reason, '')), 500), '')
  where manage_token = p_manage and status in ('pending', 'confirmed') and starts_at > now()
  returning * into v_m;
  if not found then
    return jsonb_build_object('error', 'This booking can no longer be cancelled');
  end if;
  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  values (v_m.host_id, 'meeting_cancelled', 'Cancelled: ' || coalesce(v_m.guest_name, 'a guest'),
    split_part(v_m.title, ' · ', 1) || ' on ' || to_char(v_m.starts_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST'
      || coalesce('. ' || v_m.cancellation_reason, ''),
    '/meetings?id=' || v_m.id::text, 'meeting-cancelled-' || v_m.id::text)
  on conflict (dedup_key) do nothing;
  return private.booking_for_guest(v_m);
end;
$$;

create or replace function public.move_managed_booking(p_manage text, p_starts_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.meetings;
  v_et public.event_types;
  v_problem text;
begin
  select * into v_m from public.meetings
  where manage_token = p_manage and status in ('pending', 'confirmed') and starts_at > now();
  if not found then
    return jsonb_build_object('error', 'This booking can no longer be moved');
  end if;
  perform 1 from public.profiles where id = v_m.host_id for update;
  select * into v_et from public.event_types where id = v_m.event_type_id;
  if not found then
    return jsonb_build_object('error', 'This booking can no longer be moved');
  end if;
  v_problem := private.slot_problem(v_et, p_starts_at, v_m.id);
  if v_problem is not null then
    return jsonb_build_object('error', v_problem);
  end if;
  begin
    update public.meetings
    set starts_at = p_starts_at,
        ends_at = p_starts_at + make_interval(mins => v_et.duration_minutes),
        status = case when v_et.requires_approval then 'pending' else 'confirmed' end
    where id = v_m.id
    returning * into v_m;
  exception when exclusion_violation then
    return jsonb_build_object('error', 'Someone else just booked that time. Please pick another.');
  end;
  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  values (v_m.host_id, 'meeting_moved', 'Moved: ' || coalesce(v_m.guest_name, 'a guest'),
    split_part(v_m.title, ' · ', 1) || ' is now ' || to_char(v_m.starts_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST',
    '/meetings?id=' || v_m.id::text, 'meeting-moved-' || v_m.id::text || '-' || extract(epoch from clock_timestamp())::text);
  return private.booking_for_guest(v_m);
end;
$$;

-- Bookings a signed-in student made with other people.
create or replace function public.my_bookings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.booking_for_guest(m) order by m.starts_at), '[]'::jsonb)
  from public.meetings m
  where m.guest_user_id = (select auth.uid()) and m.starts_at > now() - interval '90 days';
$$;

revoke execute on function public.get_managed_booking(text), public.cancel_managed_booking(text, text), public.move_managed_booking(text, timestamptz), public.my_bookings() from PUBLIC, anon;
grant execute on function public.get_managed_booking(text), public.cancel_managed_booking(text, text), public.move_managed_booking(text, timestamptz) to anon, authenticated;
grant execute on function public.my_bookings() to authenticated;

-- Only the booking functions may say who the guest's account is or what the token is. Otherwise a host
-- could name any student as their guest and send them notifications.
create or replace function private.guard_meeting_guest()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.guest_user_id := null;
      new.guest_mail := null;
      new.guest_mails := 0;
      new.manage_token := replace(gen_random_uuid()::text, '-', '');
    else
      new.guest_user_id := old.guest_user_id;
      new.manage_token := old.manage_token;
      new.guest_mail := old.guest_mail;
      new.guest_mails := old.guest_mails;
      -- The address the guest gave is the one that gets the emails.
      if old.guest_mail is not null then
        new.guest_email := old.guest_email;
      end if;
    end if;
    -- Someone else's meeting type would eat into their seats and daily limit.
    if new.event_type_id is not null and not exists (
      select 1 from public.event_types et where et.id = new.event_type_id and et.owner_id = new.host_id
    ) then
      raise exception 'This meeting type is not yours' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists meetings_guard_guest on public.meetings;
create trigger meetings_guard_guest before insert or update on public.meetings
  for each row execute function private.guard_meeting_guest();

-- Asked before the host's change is emailed: how the guest may be written to, or null. Counts each email.
create or replace function public.take_guest_mail(p_meeting uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.meetings;
begin
  select * into v_m from public.meetings
  where id = p_meeting and host_id = auth.uid() and guest_mail is not null and guest_mails < 6 for update;
  if not found or not private.take_mail_quota(v_m.guest_email, v_m.host_id) then
    return null;
  end if;
  update public.meetings set guest_mails = guest_mails + 1 where id = v_m.id;
  return v_m.guest_mail;
end;
$$;
revoke execute on function public.take_guest_mail(uuid) from PUBLIC, anon;
grant execute on function public.take_guest_mail(uuid) to authenticated;

-- Tells a guest who has an account when the host answers, moves or cancels.
create or replace function private.tell_guest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
begin
  if new.guest_user_id is null or auth.uid() is distinct from new.host_id then
    return new;
  end if;
  v_title := case
    when new.status = 'cancelled' and old.status <> 'cancelled' then 'Meeting cancelled'
    when new.status = 'declined' and old.status <> 'declined' then 'Meeting request declined'
    when new.status = 'confirmed' and old.status = 'pending' then 'Meeting confirmed'
    when new.starts_at <> old.starts_at then 'Meeting moved'
  end;
  if v_title is not null then
    insert into public.notifications (user_id, kind, title, body, deep_link)
    values (new.guest_user_id, 'meeting_update', v_title,
      split_part(new.title, ' · ', 1) || ', ' || to_char(new.starts_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST'
        || coalesce('. ' || new.cancellation_reason, ''),
      '/m/' || new.manage_token);
  end if;
  return new;
end;
$$;
drop trigger if exists meetings_tell_guest on public.meetings;
create trigger meetings_tell_guest after update of status, starts_at on public.meetings
  for each row execute function private.tell_guest();

-- Time polls: offer a few times, let people vote, then pick one.
create table if not exists public.meeting_polls (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  title text not null check (length(title) between 2 and 120),
  location text check (length(location) <= 300),
  duration_minutes int not null default 30 check (duration_minutes between 10 and 480),
  options timestamptz[] not null check (cardinality(options) between 2 and 20),
  chosen_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists meeting_polls_owner_idx on public.meeting_polls (owner_id, created_at desc);
create table if not exists public.meeting_poll_votes (
  poll_id uuid not null references public.meeting_polls(id) on delete cascade,
  voter_key text not null check (length(voter_key) between 16 and 64),
  name text not null check (length(name) between 2 and 80),
  picks timestamptz[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (poll_id, voter_key)
);
alter table public.meeting_polls enable row level security;
alter table public.meeting_poll_votes enable row level security;
drop policy if exists meeting_polls_own on public.meeting_polls;
create policy meeting_polls_own on public.meeting_polls for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
-- Votes are read and written only through the functions below, so a voter's key never leaves the database.
revoke all on public.meeting_polls, public.meeting_poll_votes from anon, authenticated;
grant select, insert, delete on public.meeting_polls to authenticated;

create or replace function public.get_poll(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', p.title, 'host_name', pr.full_name, 'location', p.location, 'duration_minutes', p.duration_minutes,
    'options', to_jsonb(p.options), 'chosen_at', p.chosen_at,
    'votes', coalesce((select jsonb_agg(jsonb_build_object('name', v.name, 'picks', to_jsonb(v.picks)) order by v.updated_at)
      from public.meeting_poll_votes v where v.poll_id = p.id), '[]'::jsonb)
  )
  from public.meeting_polls p join public.profiles pr on pr.id = p.owner_id
  where p.token = p_token;
$$;

create or replace function public.vote_in_poll(p_token text, p_key text, p_name text, p_picks timestamptz[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_poll public.meeting_polls;
  v_name text := left(trim(coalesce(p_name, '')), 80);
begin
  select * into v_poll from public.meeting_polls where token = p_token for update;
  if not found then
    return jsonb_build_object('error', 'This poll does not exist');
  end if;
  if v_poll.chosen_at is not null then
    return jsonb_build_object('error', 'A time has already been picked');
  end if;
  if length(v_name) < 2 or length(coalesce(p_key, '')) not between 16 and 64 then
    return jsonb_build_object('error', 'Please add your name');
  end if;
  if not coalesce(p_picks, '{}') <@ v_poll.options then
    return jsonb_build_object('error', 'That time is not in this poll');
  end if;
  if not exists (select 1 from public.meeting_poll_votes where poll_id = v_poll.id and voter_key = p_key)
     and (select count(*) from public.meeting_poll_votes where poll_id = v_poll.id) >= 200 then
    return jsonb_build_object('error', 'This poll is full');
  end if;
  insert into public.meeting_poll_votes (poll_id, voter_key, name, picks)
  values (v_poll.id, p_key, v_name, coalesce(p_picks, '{}'))
  on conflict (poll_id, voter_key) do update set name = excluded.name, picks = excluded.picks, updated_at = now();
  insert into public.notifications (user_id, kind, title, body, deep_link, dedup_key)
  values (v_poll.owner_id, 'poll_vote', v_name || ' voted', v_poll.title, '/meetings', 'poll-' || v_poll.id::text || '-' || md5(p_key))
  on conflict (dedup_key) do nothing;
  return public.get_poll(p_token);
end;
$$;

create or replace function public.finish_poll(p_token text, p_starts_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_poll public.meeting_polls;
  v_id uuid;
begin
  update public.meeting_polls set chosen_at = p_starts_at
  where token = p_token and owner_id = auth.uid() and chosen_at is null and p_starts_at = any (options)
  returning * into v_poll;
  if not found then
    return jsonb_build_object('error', 'This time cannot be picked');
  end if;
  insert into public.meetings (host_id, title, location, meeting_kind, status, starts_at, ends_at, max_attendees)
  values (v_poll.owner_id, v_poll.title, v_poll.location, 'group', 'confirmed', p_starts_at,
    p_starts_at + make_interval(mins => v_poll.duration_minutes), 200)
  returning id into v_id;
  insert into public.meeting_participants (meeting_id, name, role, rsvp_status, responded_at)
  select v_id, v.name, 'guest', 'accepted', now() from public.meeting_poll_votes v
  where v.poll_id = v_poll.id and p_starts_at = any (v.picks);
  return jsonb_build_object('ok', true, 'meeting_id', v_id);
end;
$$;
revoke execute on function public.get_poll(text), public.vote_in_poll(text, text, text, timestamptz[]), public.finish_poll(text, timestamptz) from PUBLIC, anon;
grant execute on function public.get_poll(text), public.vote_in_poll(text, text, text, timestamptz[]) to anon, authenticated;
grant execute on function public.finish_poll(text, timestamptz) to authenticated;
