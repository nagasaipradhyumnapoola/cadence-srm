"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { askDevice, devicePlatform, linkDevice } from "@/lib/device";
import { createClient } from "@/lib/supabase/client";

export function DeviceNotices() {
  const { user, toast } = useApp();
  const [platform, setPlatform] = useState<ReturnType<typeof devicePlatform>>(null);
  const [allowed, setAllowed] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const found = devicePlatform();
    setPlatform(found);
    if (!found) return;
    const check = () => void askDevice({ type: "status" }).then((a) => a && setAllowed(a.allowed));
    check();
    // Coming back from the phone's settings.
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  async function test() {
    if (!user) return;
    setBusy(true);
    const supabase = createClient();
    const linked = await linkDevice(supabase, user.id);
    const { error } = linked
      ? await supabase.from("notifications").insert({ user_id: user.id, kind: "test", title: "Notifications work", body: "This is how Cadence reaches you.", deep_link: "/notifications" })
      : { error: true };
    if (error) toast("The test did not go out", "error", "Check your internet and try again.");
    else await askDevice({ type: "check" });
    setBusy(false);
  }

  async function allOff() {
    setBusy(true);
    const { data, error } = await createClient().rpc("remove_my_notice_devices");
    setBusy(false);
    if (error) toast("That did not work", "error", "Check your internet and try again.");
    else toast(data ? "Turned off everywhere" : "Nothing was on", "success", data ? "A device starts again when you open Cadence on it." : undefined);
  }

  const device = platform === "android" ? "phone" : "computer";
  return (
    <Card>
      <h2 className="text-2xl">Notifications</h2>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {!platform
          ? "Get bookings, exam dates and reminders on your phone or computer, even when Cadence is closed. This needs the newest app."
          : !allowed
            ? `Your ${device} is blocking notifications from Cadence.`
            : platform === "android"
              ? "On. Bookings, exam dates and reminders reach this phone even when Cadence is closed. They can take about 15 minutes."
              : "On. Bookings, exam dates and reminders show on this computer. Closing the window keeps Cadence running next to the clock."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {!platform ? (
          <Button variant="outline" asChild><Link href="/downloads">Get the app</Link></Button>
        ) : !allowed ? (
          <Button onClick={() => void askDevice({ type: "settings" })}>Open settings</Button>
        ) : (
          <Button variant="outline" disabled={busy} onClick={() => void test()}>{busy ? "Sending" : "Send a test"}</Button>
        )}
        {user && <Button variant="ghost" disabled={busy} onClick={() => void allOff()}>Lost a phone? Turn off everywhere</Button>}
      </div>
    </Card>
  );
}
