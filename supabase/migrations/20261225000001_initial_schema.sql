-- Cadence SRM — Initial Production Schema
-- Extensions placed in dedicated schema per Supabase security advisors
create schema if not exists extensions;
create schema if not exists private;

create extension if not exists "vector" with schema extensions;
create extension if not exists "pg_trgm" with schema extensions;
create extension if not exists "btree_gist" with schema extensions;
create extension if not exists "pg_net" with schema extensions;
create extension if not exists "pg_cron";

-- =============================================================================
-- 1. PROFILES & IDENTITY
-- =============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9][a-z0-9_-]{2,31}$'),
  full_name text not null default '',
  email text,
  avatar_url text,
  campus text not null default 'KTR',
  program text not null default 'B.Tech',
  department text,
  specialization text,
  semester int check (semester between 1 and 8),
  section text,
  batch int check (batch in (1, 2)),
  regulation text not null default '2026',
  timezone text not null default 'Asia/Kolkata',
  bio text,
  pet_name text not null default 'Pip',
  pet_theme text not null default 'teal',
  notification_prefs jsonb not null default '{"meetings":true,"classes":true,"academics":true,"events":true,"study":true,"followups":true}'::jsonb,
  quiet_hours jsonb not null default '{"enabled":false,"start":"23:00","end":"07:00"}'::jsonb,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_handle_idx on public.profiles (handle);
create index profiles_campus_program_idx on public.profiles (campus, program, semester, section);

-- =============================================================================
-- 2. VERIFIED ACADEMIC DATA & PROVENANCE (PHASE 1 & 3)
-- =============================================================================
create table public.academic_sources (
  id text primary key,
  label text not null,
  source_type text not null,
  source_url text,
  scope jsonb not null default '{}'::jsonb,
  content_hash text,
  status text not null default 'synced',
  last_checked_at timestamptz not null default now(),
  last_synced_at timestamptz,
  record_count int not null default 0,
  issue text
);

create table public.academic_calendar_days (
  id text primary key,
  date date unique not null,
  weekday text not null,
  term text not null,
  day_order int check (day_order between 1 and 5),
  status text not null,
  event_title text,
  campus text not null default 'KTR',
  faculty text not null default 'Engineering and Technology',
  source_id text references public.academic_sources(id) on delete set null,
  source_url text,
  verified_at timestamptz not null default now()
);

create index academic_calendar_days_term_date_idx on public.academic_calendar_days (term, date);
create index academic_calendar_days_status_idx on public.academic_calendar_days (status);

create table public.calendar_reconciliation_diffs (
  id bigserial primary key,
  date date not null,
  field text not null,
  canonical_value text,
  secondary_value text,
  canonical_source text not null,
  secondary_source text not null,
  resolution text not null,
  detected_at timestamptz not null default now(),
  unique (date, field, canonical_source, secondary_source)
);

create table public.batch_slot_templates (
  id text primary key,
  campus text not null default 'KTR',
  faculty text not null default 'Engineering and Technology',
  term text,
  batch int not null check (batch in (1, 2)),
  day_order int not null check (day_order between 1 and 5),
  period int not null check (period between 1 and 12),
  start_time time not null,
  end_time time not null,
  slots text[] not null default '{}',
  source_id text references public.academic_sources(id) on delete set null,
  verified_at timestamptz not null default now()
);

create index batch_slot_templates_lookup_idx on public.batch_slot_templates (batch, day_order, period);

create table public.curriculum_rows (
  id bigserial primary key,
  row_key text unique not null,
  regulation text not null default '2026',
  program text not null default 'B.Tech',
  specialization text,
  semester int,
  course_code text,
  course_title text not null,
  course_type text,
  credits numeric,
  category text,
  source_url text,
  verified_at timestamptz not null default now()
);

create index curriculum_rows_spec_sem_idx on public.curriculum_rows (specialization, semester);
create index curriculum_rows_code_idx on public.curriculum_rows (course_code);

create table public.campus_rooms (
  id bigserial primary key,
  room_key text unique not null,
  building text,
  floor text,
  room_code text,
  room_type text,
  capacity int,
  notes text,
  source_url text,
  status text not null default 'historical_reference'
);

create table public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  term text not null,
  course_code text not null,
  course_title text not null,
  slot_label text not null,
  course_type text,
  room text,
  credits numeric,
  faculty_name text,
  source_type text not null default 'manual',
  verified_at timestamptz not null default now(),
  is_active boolean not null default true,
  unique (user_id, term, course_code, slot_label)
);

create index student_enrollments_user_idx on public.student_enrollments (user_id, term);

create table public.student_academic_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_type text not null check (record_type in ('attendance','marks','exam','course_status','announcement')),
  term text,
  course_code text,
  title text not null,
  metric_value numeric,
  metric_max numeric,
  percentage numeric,
  grade text,
  exam_date date,
  start_time time,
  end_time time,
  hall text,
  metadata jsonb not null default '{}'::jsonb,
  source_type text not null default 'manual',
  content_hash text,
  verified_at timestamptz not null default now()
);

create index student_academic_records_user_type_idx on public.student_academic_records (user_id, record_type, course_code);

create table public.student_attendance_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  period int,
  course_code text not null,
  status text not null check (status in ('present','absent','cancelled','od')),
  note text,
  source text not null default 'student_reported',
  created_at timestamptz not null default now()
);

create index student_attendance_logs_user_date_idx on public.student_attendance_logs (user_id, date, course_code);

create table public.academia_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  portal text not null default 'academia+evarsity',
  alias text,
  sync_status text not null default 'not_connected' check (sync_status in ('not_connected','synced','syncing','stale','error','needs_reauth')),
  last_sync_at timestamptz,
  last_content_hash text,
  stale_after_hours int not null default 24,
  scope jsonb not null default '{}'::jsonb,
  sync_error text,
  updated_at timestamptz not null default now()
);

create table public.academic_change_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  change_type text not null,
  summary text not null,
  old_value jsonb,
  new_value jsonb,
  affected_meeting_ids uuid[] not null default '{}',
  proposal jsonb,
  status text not null default 'pending' check (status in ('pending','accepted','dismissed')),
  detected_at timestamptz not null default now()
);

create index academic_change_events_user_idx on public.academic_change_events (user_id, status);

-- =============================================================================
-- 3. CORE SCHEDULING, AVAILABILITY, MEETINGS & CONTACTS (PHASE 2)
-- =============================================================================
create table public.event_types (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  title text not null,
  description text default '',
  duration_minutes int not null check (duration_minutes between 10 and 480),
  kind text not null default 'one_on_one' check (kind in ('one_on_one','group','collective','one_time')),
  max_attendees int not null default 1 check (max_attendees between 1 and 200),
  location_type text not null default 'in_person' check (location_type in ('in_person','google_meet','phone','custom','online')),
  location_value text default 'SRM KTR Campus',
  buffer_before_min int not null default 0 check (buffer_before_min between 0 and 120),
  buffer_after_min int not null default 10 check (buffer_after_min between 0 and 120),
  min_notice_min int not null default 60 check (min_notice_min >= 0),
  daily_limit int check (daily_limit is null or daily_limit > 0),
  booking_window_days int not null default 30 check (booking_window_days between 1 and 180),
  visibility text not null default 'public' check (visibility in ('public','private','unlisted')),
  color text not null default '#0D9488',
  invitee_questions jsonb not null default '[]'::jsonb,
  recurrence_options text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create index event_types_owner_idx on public.event_types (owner_id, is_active);

create table public.one_time_links (
  id uuid primary key default gen_random_uuid(),
  event_type_id uuid not null references public.event_types(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  token text unique not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by_email text,
  created_at timestamptz not null default now()
);

create index one_time_links_owner_idx on public.one_time_links (owner_id);
create index one_time_links_token_idx on public.one_time_links (token);

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day_of_week int not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  rule_kind text not null default 'preferred' check (rule_kind in ('preferred','unavailable','protected_study','club')),
  label text,
  is_active boolean not null default true,
  check (start_time < end_time)
);

create index availability_rules_user_idx on public.availability_rules (user_id, day_of_week);

create table public.personal_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'personal' check (category in ('personal','study','deadline','club','exam_prep','recurring','saved_event')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  recurrence_rule text,
  is_protected boolean not null default true,
  location text,
  color text default '#EA580C',
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at)
);

create index personal_events_user_range_idx on public.personal_events (user_id, starts_at, ends_at);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  linked_user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  email text,
  phone text,
  relationship_category text not null default 'classmate' check (relationship_category in ('classmate','friend','teammate','faculty','club_member','mentor','other')),
  department text,
  club_or_group text,
  notes text,
  is_favorite boolean not null default false,
  shared_availability_enabled boolean not null default false,
  last_interaction_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index contacts_owner_idx on public.contacts (owner_id, relationship_category);
create index contacts_owner_email_idx on public.contacts (owner_id, lower(email));
create index contacts_name_trgm_idx on public.contacts using gin (full_name extensions.gin_trgm_ops);

create table public.contact_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#0D9488',
  description text,
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

create index contact_groups_owner_idx on public.contact_groups (owner_id);

create table public.contact_group_members (
  group_id uuid not null references public.contact_groups(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  primary key (group_id, contact_id)
);

create index contact_group_members_contact_idx on public.contact_group_members (contact_id);

create table public.contact_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index contact_notes_contact_idx on public.contact_notes (contact_id, created_at desc);

create table public.contact_followups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  title text not null,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','done','snoozed')),
  created_at timestamptz not null default now()
);

create index contact_followups_owner_due_idx on public.contact_followups (owner_id, status, due_at);

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  event_type_id uuid references public.event_types(id) on delete set null,
  host_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  location text,
  meeting_kind text not null default 'one_on_one' check (meeting_kind in ('one_on_one','group','collective','one_time')),
  status text not null default 'confirmed' check (status in ('pending','confirmed','declined','cancelled','rescheduled','completed')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  time_range tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  max_attendees int not null default 1,
  recurrence_rule text,
  parent_meeting_id uuid references public.meetings(id) on delete set null,
  guest_name text,
  guest_email text,
  invitee_answers jsonb not null default '{}'::jsonb,
  meeting_notes text default '',
  rescheduled_from_id uuid references public.meetings(id) on delete set null,
  cancellation_reason text,
  follow_up_of_id uuid references public.meetings(id) on delete set null,
  source_link_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at),
  constraint meetings_no_double_booking_1on1
    exclude using gist (host_id with =, time_range with &&)
    where (status in ('pending','confirmed') and meeting_kind in ('one_on_one','one_time'))
);

create index meetings_host_time_idx on public.meetings (host_id, starts_at);
create index meetings_status_idx on public.meetings (status, starts_at);

create table public.meeting_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  name text not null,
  email text,
  role text not null default 'attendee' check (role in ('host','attendee','guest')),
  rsvp_status text not null default 'accepted' check (rsvp_status in ('pending','accepted','declined','tentative')),
  responded_at timestamptz
);

create index meeting_participants_meeting_idx on public.meeting_participants (meeting_id);
create index meeting_participants_user_idx on public.meeting_participants (user_id);

-- =============================================================================
-- 4. AUTONOMOUS EVENT DISCOVERY (PHASE 4)
-- =============================================================================
create table public.event_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text unique not null,
  source_kind text not null default 'official' check (source_kind in ('official','club','rss','api','aggregator')),
  scope text not null default 'internal' check (scope in ('internal','external')),
  is_active boolean not null default true,
  last_checked_at timestamptz,
  last_status text
);

create table public.discovered_events (
  id uuid primary key default gen_random_uuid(),
  external_key text unique not null,
  title text not null,
  organizer text not null,
  scope text not null default 'internal' check (scope in ('internal','external')),
  category text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  venue text,
  registration_deadline timestamptz,
  registration_url text,
  eligibility text,
  fee text,
  source_url text not null,
  verified boolean not null default false,
  status text not null default 'upcoming' check (status in ('upcoming','cancelled','expired','rescheduled','pending_review')),
  summary text,
  content_hash text,
  last_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index discovered_events_scope_start_idx on public.discovered_events (scope, verified, starts_at);
create index discovered_events_title_trgm_idx on public.discovered_events using gin (title extensions.gin_trgm_ops);

create table public.saved_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.discovered_events(id) on delete cascade,
  reminder_enabled boolean not null default true,
  added_to_calendar boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

create table public.followed_organizers (
  user_id uuid not null references auth.users(id) on delete cascade,
  organizer text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, organizer)
);

-- =============================================================================
-- 5. ACADEMIC INTELLIGENCE, RESOURCES & PYQ ENGINE (PHASE 5)
-- =============================================================================
create table public.study_resources (
  id uuid primary key default gen_random_uuid(),
  course_code text,
  title text not null,
  platform text not null,
  url text unique not null,
  resource_type text not null check (resource_type in ('notes','pyq','tool','library','video')),
  regulation text,
  description text,
  verified_at timestamptz not null default now(),
  is_active boolean not null default true
);

create table public.pyq_papers_cache (
  id text primary key,
  course_code text not null,
  course_name text,
  exam_type text,
  year int,
  regulation text,
  file_url text,
  extracted_topics jsonb not null default '[]'::jsonb,
  sample_questions jsonb not null default '[]'::jsonb,
  source_api text not null default 'https://srm-pyq-api.onrender.com',
  fetched_at timestamptz not null default now()
);

create index pyq_papers_cache_course_idx on public.pyq_papers_cache (course_code, year desc);

create table public.pyq_topic_stats (
  id uuid primary key default gen_random_uuid(),
  course_code text not null,
  topic text not null,
  exam_type text not null default 'ALL',
  appearance_count int not null default 1,
  total_papers int not null default 1,
  years int[] not null default '{}',
  priority_score numeric not null default 0,
  updated_at timestamptz not null default now(),
  unique (course_code, topic, exam_type)
);

create index pyq_topic_stats_course_idx on public.pyq_topic_stats (course_code, priority_score desc);

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_code text not null,
  recommended_topic text not null,
  reason text not null,
  duration_minutes int not null default 60,
  proposed_starts_at timestamptz,
  proposed_ends_at timestamptz,
  status text not null default 'proposed' check (status in ('proposed','accepted','dismissed','completed')),
  agent_run_id uuid,
  created_at timestamptz not null default now()
);

create index study_plans_user_idx on public.study_plans (user_id, status);

-- =============================================================================
-- 6. LIVE SRM RAG (HYBRID FTS + PGVECTOR) (PHASE 6)
-- =============================================================================
create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,
  source_id text not null,
  source_url text,
  title text not null,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  content_hash text unique not null,
  visibility text not null default 'public' check (visibility in ('public','private')),
  owner_id uuid references auth.users(id) on delete cascade,
  tsv tsvector generated always as (to_tsvector('english', coalesce(title,'') || ' ' || coalesce(content,''))) stored,
  embedding extensions.vector(384),
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index knowledge_chunks_tsv_idx on public.knowledge_chunks using gin (tsv);
create index knowledge_chunks_embedding_idx on public.knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops);
create index knowledge_chunks_owner_idx on public.knowledge_chunks (visibility, owner_id);

create table public.assistant_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index assistant_threads_user_idx on public.assistant_threads (user_id, updated_at desc);

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.assistant_threads(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','tool')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  tool_calls jsonb not null default '[]'::jsonb,
  agent_kind text not null default 'srm_rag',
  created_at timestamptz not null default now()
);

create index assistant_messages_thread_idx on public.assistant_messages (thread_id, created_at);

-- =============================================================================
-- 7. AGENT ORCHESTRATION, AUDIT & DURABLE JOB QUEUE (PHASE 7)
-- =============================================================================
create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  agent_name text not null check (agent_name in ('event_discovery','academic_intelligence','srm_rag')),
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','completed','failed','needs_approval')),
  steps jsonb not null default '[]'::jsonb,
  input jsonb not null default '{}'::jsonb,
  output jsonb not null default '{}'::jsonb,
  token_budget int not null default 8000,
  tokens_used int not null default 0,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index agent_runs_agent_started_idx on public.agent_runs (agent_name, started_at desc);
create index agent_runs_user_idx on public.agent_runs (user_id);

create table public.job_queue (
  id bigserial primary key,
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','completed','failed','dead_letter')),
  attempts int not null default 0,
  max_attempts int not null default 3,
  run_after timestamptz not null default now(),
  worker_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index job_queue_pending_idx on public.job_queue (status, run_after) where status = 'pending';

create table public.audit_logs (
  id bigserial primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_kind text not null default 'user',
  action text not null,
  resource_type text not null,
  resource_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- =============================================================================
-- 8. NOTIFICATIONS, PUSH & MESSAGING (PHASE 8)
-- =============================================================================
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index messages_sender_idx on public.messages (sender_id, created_at desc);
create index messages_recipient_idx on public.messages (recipient_id, created_at desc);
create index messages_contact_idx on public.messages (contact_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  deep_link text,
  dedup_key text unique,
  delivery_status text not null default 'unread' check (delivery_status in ('unread','read','snoozed','dismissed')),
  scheduled_for timestamptz not null default now(),
  snoozed_until timestamptz,
  read_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index notifications_user_status_idx on public.notifications (user_id, delivery_status, created_at desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('web','android','desktop')),
  token_or_endpoint text unique not null,
  subscription jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id, is_active);

-- =============================================================================
-- 9. APP RELEASES & DOWNLOADS HUB
-- =============================================================================
create table public.app_releases (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('android-apk','windows-exe')),
  version text not null,
  filename text not null,
  download_url text not null,
  size_bytes bigint not null default 0,
  sha256 text,
  release_notes text default '',
  is_latest boolean not null default true,
  published_at timestamptz not null default now(),
  unique (platform, version)
);
