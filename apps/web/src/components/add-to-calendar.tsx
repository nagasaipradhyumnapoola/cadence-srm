"use client";

import { Button } from "@/components/ui";
import { generateIcsEvent, googleCalendarUrl, outlookCalendarUrl } from "@/lib/ics";

/** Three ways to keep a booking: Google, Outlook, or a file any calendar opens. */
export function AddToCalendar({ id, title, location, startsAt, endsAt }: { id: string; title: string; location: string; startsAt: string; endsAt: string }) {
  const event = { title, location, startsAt, endsAt };
  function save() {
    const url = URL.createObjectURL(new Blob([generateIcsEvent({ uid: id, ...event })], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "cadence-meeting.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">Add to your calendar</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <a href={googleCalendarUrl(event)} target="_blank" rel="noreferrer">Google</a>
        </Button>
        <Button variant="outline" asChild>
          <a href={outlookCalendarUrl(event)} target="_blank" rel="noreferrer">Outlook</a>
        </Button>
        <Button variant="outline" onClick={save}>Calendar file</Button>
      </div>
    </div>
  );
}
