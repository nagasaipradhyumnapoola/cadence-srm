"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "@/components/providers";
import { formatClock } from "@/lib/utils";

export type ClassRole = "owner" | "rep" | "member";

export interface MyClass {
  id: string;
  name: string;
  joinCode: string;
  role: ClassRole;
}

export interface ClassExam {
  id: string;
  class_id: string;
  exam_name: string;
  subject: string;
  course_code: string | null;
  exam_date: string;
  start_time: string | null;
  end_time: string | null;
  venue: string | null;
  syllabus: string | null;
}

export function examTime(e: Pick<ClassExam, "start_time" | "end_time">): string | null {
  if (!e.start_time) return null;
  return e.end_time ? `${formatClock(e.start_time)} to ${formatClock(e.end_time)}` : formatClock(e.start_time);
}

/** The student's classes and their shared exams, kept current while the page is open. */
export function useClassExams() {
  const { user } = useApp();
  const supabase = useMemo(() => createClient(), []);
  const channelId = useId();
  const uid = user?.id ?? null;
  const [classes, setClasses] = useState<MyClass[]>([]);
  const [exams, setExams] = useState<ClassExam[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "not-set-up" | "failed">("loading");

  const reload = useCallback(async () => {
    if (!uid) return;
    const [mine, all] = await Promise.all([
      supabase.from("class_members").select("role, class_groups(id, name, join_code)").eq("user_id", uid),
      supabase.from("class_exams").select("*").order("exam_date").order("start_time", { nullsFirst: false }).limit(500),
    ]);
    const error = mine.error ?? all.error;
    if (error) {
      setStatus(error.code === "PGRST205" || error.code === "42P01" ? "not-set-up" : "failed");
      return;
    }
    const rows = (mine.data ?? []) as unknown as Array<{ role: ClassRole; class_groups: { id: string; name: string; join_code: string } | null }>;
    setClasses(rows.flatMap((r) => (r.class_groups ? [{ id: r.class_groups.id, name: r.class_groups.name, joinCode: r.class_groups.join_code, role: r.role }] : [])));
    setExams((all.data ?? []) as ClassExam[]);
    setStatus("ready");
  }, [supabase, uid]);

  useEffect(() => {
    if (!uid) return;
    void reload();
    const channel = supabase
      .channel(`class-exams-${uid}-${channelId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "class_exams" }, () => void reload())
      // Removals reach classmates through their notice.
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, () => void reload())
      .subscribe();
    const visible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      void supabase.removeChannel(channel);
    };
  }, [supabase, uid, channelId, reload]);

  return { classes, exams, status, reload };
}
