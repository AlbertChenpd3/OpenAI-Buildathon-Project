// Owner: Backend. POST /api/notify: schedule phone pushes via ntfy.sh (CONTRACTS.md §5).
import { NextResponse } from "next/server";
import type { NotifyRequest, NotifyResponse } from "@/lib/types";
import { errorMessage } from "@/lib/server/openai";

export async function POST(req: Request) {
  try {
    const topic = process.env.NTFY_TOPIC;
    if (!topic) return NextResponse.json({ error: "NTFY_TOPIC is not set in web/.env.local" }, { status: 500 });
    const { reminders = [] } = (await req.json()) as Partial<NotifyRequest>;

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
        if (!res.ok) throw new Error(`ntfy HTTP ${res.status}: ${await res.text()}`);
      })
    );

    const failed = results.filter((r) => r.status === "rejected");
    failed.forEach((f) => console.error("[api/notify]", (f as PromiseRejectedResult).reason));
    const body: NotifyResponse = { scheduled: results.length - failed.length, failed: failed.length };
    return NextResponse.json(body, { status: failed.length && !body.scheduled ? 502 : 200 });
  } catch (e) {
    console.error("[api/notify]", e);
    return NextResponse.json({ error: errorMessage(e) }, { status: 500 });
  }
}
