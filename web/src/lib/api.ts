// SHARED + FROZEN. Owner: Backend. The ONLY way the browser talks to the server.
// Frontend and 3D code call these functions; they never call fetch("/api/...") directly.
import type {
  AnalyzeResponse,
  Item,
  NotifyResponse,
  PlanResponse,
  Reminder,
  ZonesConfig,
} from "./types";

export const DEMO_PHOTO_URL = "/demo/fridge.jpg";
const DEMO_KEY = "fridgetwin.demo";

/** Demo mode = serve saved results from /public/demo instead of calling OpenAI. ?demo=1 / ?demo=0 override. */
export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search).get("demo");
  if (q === "1") return true;
  if (q === "0") return false;
  try {
    return window.localStorage.getItem(DEMO_KEY) === "1";
  } catch {
    return false;
  }
}

export function setDemoMode(on: boolean): void {
  try {
    window.localStorage.setItem(DEMO_KEY, on ? "1" : "0");
  } catch {
    /* storage unavailable: ignore */
  }
}

/** The user's LOCAL calendar date as YYYY-MM-DD (never the server's UTC date). */
export function localToday(d: Date = new Date()): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`GET ${url} failed: HTTP ${r.status}`);
  return (await r.json()) as T;
}

async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(data.error || `POST ${url} failed: HTTP ${r.status}`);
  return data;
}

/** Photo (data URL from resizeImage) → inventory. */
export async function analyzeFridge(imageDataUrl: string): Promise<AnalyzeResponse> {
  if (isDemoMode()) {
    await sleep(1500);
    return getJSON<AnalyzeResponse>("/demo/analyze.json");
  }
  return postJSON<AnalyzeResponse>("/api/analyze", { image: imageDataUrl, today: localToday() });
}

/** Inventory → 3-day dinner plan that uses the most urgent items first. */
export async function planMeals(items: Item[], preferences = "", days = 3, servings = 2): Promise<PlanResponse> {
  if (isDemoMode()) {
    await sleep(1500);
    return getJSON<PlanResponse>("/demo/plan.json");
  }
  return postJSON<PlanResponse>("/api/plan", { items, days, servings, preferences, today: localToday() });
}

/** Sends/schedules phone pushes via ntfy. Always real, even in demo mode. */
export async function scheduleReminders(reminders: Reminder[]): Promise<NotifyResponse> {
  return postJSON<NotifyResponse>("/api/notify", { reminders });
}

/** 3D calibration file (owner: 3D). */
export async function loadZones(): Promise<ZonesConfig> {
  return getJSON<ZonesConfig>("/demo/zones.json");
}

/** Shrinks a camera photo to <= maxSide px JPEG (phone photos are 3-5 MB; this makes ~200 KB). */
export async function resizeImage(file: Blob, maxSide = 1280, quality = 0.8): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas not supported");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Loads a same-origin image URL (e.g. DEMO_PHOTO_URL) and returns it resized as a data URL. */
export async function urlToDataUrl(url: string): Promise<string> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url}`);
  return resizeImage(await r.blob());
}

/**
 * Reminders for a plan, in the user's LOCAL time zone:
 *  - one "now" push (at_unix 0) for the on-stage demo,
 *  - one push at 17:00 local on each plan day (skipped if that time has already passed).
 */
export function buildReminders(plan: PlanResponse, items: Item[], now: Date = new Date()): Reminder[] {
  const atRisk = items.filter((i) => i.status !== "ok").length;
  const first = plan.days[0];
  const reminders: Reminder[] = [
    {
      title: "FridgeTwin",
      message: `${atRisk} item${atRisk === 1 ? "" : "s"} expire soon. Tonight: ${first ? first.dish : "check your plan"}`,
      at_unix: 0,
    },
  ];
  plan.days.forEach((day, i) => {
    const t = new Date(now);
    t.setDate(now.getDate() + i);
    t.setHours(17, 0, 0, 0);
    if (t.getTime() > now.getTime() + 60_000) {
      reminders.push({ title: `${day.label}: ${day.dish}`, message: day.why, at_unix: Math.floor(t.getTime() / 1000) });
    }
  });
  return reminders;
}
