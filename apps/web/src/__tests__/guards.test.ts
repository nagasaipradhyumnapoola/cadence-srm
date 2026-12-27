import { describe, expect, it } from "vitest";
import { describeRecord, recordChanged } from "@/lib/academia-import";
import { allowRequest } from "@/lib/rate-limit";

describe("rate limit", () => {
  it("blocks past the limit, counts callers apart, and opens again", () => {
    expect([1, 2, 3].map((n) => allowRequest("a", 2, 1000, n))).toEqual([true, true, false]);
    expect(allowRequest("b", 2, 1000, 3)).toBe(true);
    expect(allowRequest("a", 2, 1000, 1500)).toBe(true);
  });
});

describe("portal records", () => {
  const stored = { metric_value: 12, metric_max: 15, grade: null, exam_date: null, start_time: "10:00:00", end_time: null, hall: null };
  it("sees a new mark but not a time written differently", () => {
    expect(recordChanged(stored, { ...stored, start_time: "10:00" })).toBe(false);
    expect(recordChanged(stored, { ...stored, metric_value: 13 })).toBe(true);
  });
  it("describes changes in plain words", () => {
    expect(describeRecord({ record_type: "marks", title: "DBMS", metric_value: 12, metric_max: 15, metadata: { assessment: "CT1" } })).toBe("DBMS CT1: 12/15");
    expect(describeRecord({ record_type: "marks", title: "DBMS", metric_value: null, metric_max: 15 })).toBe("DBMS: absent");
  });
});
