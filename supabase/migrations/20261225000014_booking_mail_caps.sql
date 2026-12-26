-- Cadence SRM: firmer limits on booking emails.
-- An address nobody confirmed has one total for the day, one host can only send a few to the same address, and a signed-in
-- guest's own bookings are counted apart from the changes a host makes.

alter table private.booking_mails drop constraint if exists booking_mails_kind_check;
update private.booking_mails set kind = 'own_booking' where kind = 'own';
alter table private.booking_mails add constraint booking_mails_kind_check check (kind in ('booking', 'change', 'own_booking', 'own_change'));

-- True counts as sent.
create or replace function private.take_mail_quota(p_recipient text, p_host uuid, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to text := lower(p_recipient);
  v_kind integer;
  v_unconfirmed integer;
  v_pair integer;
  v_host integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('booking-mail-host:' || p_host::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('booking-mail-to:' || v_to, 0));
  delete from private.booking_mails where sent_at < now() - interval '1 day';

  select count(*) filter (where kind = p_kind), count(*) filter (where kind in ('booking', 'change')),
    count(*) filter (where kind = p_kind and host_id = p_host)
  into v_kind, v_unconfirmed, v_pair
  from private.booking_mails where recipient = v_to;
  select count(*) into v_host from private.booking_mails where host_id = p_host and kind = p_kind;

  if v_host >= 60
    or (p_kind = 'booking' and v_kind >= 5)
    or (p_kind in ('booking', 'change') and v_unconfirmed >= 10)
    or (p_kind = 'change' and v_pair >= 4)
    or (p_kind = 'own_booking' and v_kind >= 10)
    or (p_kind = 'own_change' and (v_kind >= 20 or v_pair >= 6)) then
    return false;
  end if;
  insert into private.booking_mails (recipient, host_id, kind) values (v_to, p_host, p_kind);
  return true;
end;
$$;
revoke execute on function private.take_mail_quota(text, uuid, text) from PUBLIC, anon, authenticated;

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

  if v_email is not null then
    v_mail := case when exists (
      select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = v_email and u.email_confirmed_at is not null
    ) then 'full' else 'plain' end;
    -- Kept even when this first email is over the limit, so later changes can still be sent.
    update public.meetings set guest_mail = v_mail where id = v_meeting.id;
    if not private.take_mail_quota(v_email, v_host.id, case v_mail when 'full' then 'own_booking' else 'booking' end) then
      v_mail := null;
    else
      update public.meetings set guest_mails = 1 where id = v_meeting.id;
    end if;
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
  if not found or not private.take_mail_quota(v_m.guest_email, v_m.host_id, case v_m.guest_mail when 'full' then 'own_change' else 'change' end) then
    return null;
  end if;
  update public.meetings set guest_mails = guest_mails + 1 where id = v_m.id;
  return v_m.guest_mail;
end;
$$;
