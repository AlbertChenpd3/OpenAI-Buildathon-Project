"use client";
// Owner: Frontend. STUB: a plain integration harness proving every part connects.
// The frontend owner rebuilds this into the real UI (see prompts/01_FRONTEND.md),
// keeping all server calls going through "@/lib/api" and rendering <FridgeScene items photoUrl />.
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { Item, PlanResponse } from "@/lib/types";
import { STATUS_COLORS } from "@/lib/rules";
import {
  analyzeFridge,
  buildReminders,
  DEMO_PHOTO_URL,
  isDemoMode,
  planMeals,
  resizeImage,
  scheduleReminders,
  setDemoMode,
  urlToDataUrl,
} from "@/lib/api";

const FridgeScene = dynamic(() => import("@/components/three/FridgeScene"), { ssr: false });

export default function Home() {
  const [demo, setDemo] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>("");

  // Read browser-only state after mount (the page is prerendered, so no window access during render).
  useEffect(() => {
    const on = isDemoMode();
    queueMicrotask(() => setDemo(on));
  }, []);

  async function run<T>(label: string, fn: () => Promise<T>) {
    setBusy(label);
    setMsg("");
    try {
      return await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function analyze(dataUrl: string) {
    setPhoto(dataUrl);
    const res = await run("Analyzing…", () => analyzeFridge(dataUrl));
    if (res) {
      setItems([...res.items].sort((a, b) => a.days_left - b.days_left));
      setPlan(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">FridgeTwin (skeleton)</h1>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={demo}
            onChange={(e) => {
              setDemoMode(e.target.checked);
              setDemo(isDemoMode());
            }}
          />
          Demo
        </label>
      </header>

      <section className="flex gap-2">
        <label className="cursor-pointer rounded-lg bg-black px-4 py-2 text-white">
          Snap fridge
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) await analyze(await resizeImage(f));
            }}
          />
        </label>
        <button className="rounded-lg border px-4 py-2" onClick={async () => analyze(await urlToDataUrl(DEMO_PHOTO_URL))}>
          Use demo photo
        </button>
      </section>

      {busy && <p className="text-sm text-slate-500">{busy}</p>}
      {msg && <p className="text-sm text-red-600">{msg}</p>}

      {items.length > 0 && (
        <>
          <ul className="flex flex-col gap-1">
            {items.map((it) => (
              <li key={it.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm">
                <span>
                  {it.name} <span className="text-slate-400">({it.zone})</span>
                </span>
                <span className="rounded-full px-2 text-white" style={{ background: STATUS_COLORS[it.status] }}>
                  {it.days_left}d
                </span>
              </li>
            ))}
          </ul>

          <div className="h-96">
            <FridgeScene items={items} photoUrl={photo} />
          </div>

          <button
            className="rounded-lg bg-emerald-600 px-4 py-2 text-white"
            onClick={async () => {
              const p = await run("Planning…", () => planMeals(items));
              if (p) setPlan(p);
            }}
          >
            Plan my next 3 days
          </button>
        </>
      )}

      {plan && (
        <section className="flex flex-col gap-2">
          {plan.days.map((d) => (
            <div key={d.day_index} className="rounded border p-3 text-sm">
              <b>{d.label}:</b> {d.dish} · {d.co2e_rescued_kg} kg CO₂e rescued
            </div>
          ))}
          <button
            className="rounded-lg bg-indigo-600 px-4 py-2 text-white"
            onClick={async () => {
              const r = await run("Scheduling…", () => scheduleReminders(buildReminders(plan, items)));
              if (r) setMsg(`Reminders scheduled: ${r.scheduled} (failed: ${r.failed})`);
            }}
          >
            Schedule reminders
          </button>
        </section>
      )}
    </main>
  );
}
