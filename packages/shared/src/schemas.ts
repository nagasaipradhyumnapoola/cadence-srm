import { z } from "zod";

export const RelationshipCategorySchema = z.enum([
  "classmate",
  "friend",
  "teammate",
  "faculty",
  "club_member",
  "mentor",
  "other",
]);

export const EventTypeCreateSchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/),
  title: z.string().min(2).max(120),
  description: z.string().max(600).optional().default(""),
  duration_minutes: z.number().int().min(10).max(480),
  kind: z.enum(["one_on_one", "group", "collective", "one_time"]).default("one_on_one"),
  max_attendees: z.number().int().min(1).max(200).default(1),
  location_type: z.enum(["in_person", "google_meet", "phone", "custom", "online"]).default("in_person"),
  location_value: z.string().max(200).default("SRM KTR Campus"),
  buffer_before_min: z.number().int().min(0).max(120).default(0),
  buffer_after_min: z.number().int().min(0).max(120).default(10),
  min_notice_min: z.number().int().min(0).max(10080).default(60),
  daily_limit: z.number().int().positive().nullable().optional(),
  booking_window_days: z.number().int().min(1).max(180).default(30),
  visibility: z.enum(["public", "private", "unlisted"]).default("public"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0D9488"),
  invitee_questions: z
    .array(
      z.object({
        id: z.string(),
        label: z.string().min(1).max(160),
        required: z.boolean().default(false),
      })
    )
    .default([]),
});

export const PublicBookingSchema = z.object({
  handle: z.string().min(2).max(40),
  slug: z.string().min(2).max(64),
  starts_at: z.string().datetime(),
  guest_name: z.string().min(2).max(120),
  guest_email: z.string().email().optional().or(z.literal("")),
  answers: z.record(z.string()).optional().default({}),
  token: z.string().optional(),
  notes: z.string().max(500).optional().default(""),
});

export const ContactCreateSchema = z.object({
  full_name: z.string().min(2).max(120),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().max(32).optional().or(z.literal("")),
  relationship_category: RelationshipCategorySchema.default("classmate"),
  department: z.string().max(120).optional().default(""),
  club_or_group: z.string().max(120).optional().default(""),
  notes: z.string().max(2000).optional().default(""),
  is_favorite: z.boolean().optional().default(false),
  shared_availability_enabled: z.boolean().optional().default(false),
});

export const PersonalEventSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(800).optional().default(""),
  category: z.enum(["personal", "study", "deadline", "club", "exam_prep", "recurring", "saved_event"]).default("personal"),
  starts_at: z.string().datetime(),
  ends_at: z.string().datetime(),
  recurrence_rule: z.string().max(120).nullable().optional(),
  is_protected: z.boolean().default(true),
  location: z.string().max(200).optional().default(""),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default("#EA580C"),
});

export const AttendanceLogSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  period: z.number().int().min(1).max(12).nullable().optional(),
  course_code: z.string().min(3).max(24),
  status: z.enum(["present", "absent", "cancelled", "od"]),
  note: z.string().max(300).optional().default(""),
});

export const AssistantQuerySchema = z.object({
  message: z.string().min(1).max(2000),
  thread_id: z.string().uuid().optional(),
});

export const PetStatusSchema = z.object({
  dayOrder: z.number().nullable(),
  mood: z.enum(["idle", "happy", "focus", "thinking", "urgent", "studying", "sleep", "wave"]),
  headline: z.string(),
  subtext: z.string(),
  nextClassInMin: z.number().nullable(),
  pendingInvites: z.number(),
  attendanceAlertCount: z.number(),
});

export type EventTypeCreate = z.infer<typeof EventTypeCreateSchema>;
export type PublicBooking = z.infer<typeof PublicBookingSchema>;
export type ContactCreate = z.infer<typeof ContactCreateSchema>;
export type PersonalEventInput = z.infer<typeof PersonalEventSchema>;
export type AttendanceLogInput = z.infer<typeof AttendanceLogSchema>;
