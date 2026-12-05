// Owner: Backend. POST /api/notify: schedule phone pushes via ntfy.sh (CONTRACTS.md §5).
import { NextResponse } from "next/server";
import type { NotifyRequest, NotifyResponse } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const topic = process.env.NTFY_TOPIC;
    if (!topic) return NextResponse.json({ error: "NTFY_TOPIC is not set in web/.env.local" }, { status: 500 });
    const payload = (await req.json().catch(() => null)) as Partial<NotifyRequest> | null;
    const reminders = payload?.reminders;
    if (!Array.isArray(reminders) || !reminders.every((reminder) =>
      reminder && typeof reminder.title === "string" && typeof reminder.message === "string" &&
      Number.isSafeInteger(reminder.at_unix) && reminder.at_unix >= 0
    )) {
      return NextResponse.json({ error: "Body must include a valid reminders array" }, { status: 400 });
    }

    const results = await Promise.allSettled(
      reminders.map(async (r) => {
        // JSON publish = POST to the ntfy root URL. Avoids header-encoding issues with emoji/non-ASCII.
        const res = await fetch("https://ntfy.sh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic,
            title: r.title,
            message: r.message,
            tags: ["alarm_clock"],
            priority: r.at_unix ? 4 : 5,
            ...(r.at_unix ? { delay: String(r.at_unix) } : {}), // unix seconds → scheduled delivery
            ...(process.env.APP_URL ? { click: process.env.APP_URL } : {}),
          }),
        });
        if (!res.ok) throw new Error(`ntfy HTTP ${res.status}`);
      })
    );

    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length) console.error(`[api/notify] ${failed.length} reminder publishes failed`);
    const body: NotifyResponse = { scheduled: results.length - failed.length, failed: failed.length };
    if (body.failed && !body.scheduled) {
      return NextResponse.json({ error: "Could not publish reminders" }, { status: 502 });
    }
    return NextResponse.json(body);
  } catch {
    console.error("[api/notify] Could not process reminders");
    return NextResponse.json({ error: "Could not process reminders" }, { status: 500 });
  }
}
