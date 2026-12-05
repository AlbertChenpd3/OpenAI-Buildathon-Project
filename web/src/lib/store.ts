import { useEffect, useState } from "react";
import type { Item, PlanResponse } from "@/lib/types";
import { CATEGORIES, ZONES } from "@/lib/types";

const KEY = "fridgetwin.v1";
const EMPTY: FridgeState = {
  photoUrl: null,
  items: [],
  plan: null,
  rescued: { kg: 0, co2e_kg: 0 },
  analyzedAt: null,
  scanNotes: "",
};

export interface FridgeState {
  photoUrl: string | null;
  items: Item[];
  plan: PlanResponse | null;
  rescued: { kg: number; co2e_kg: number };
  analyzedAt: string | null;
  scanNotes: string;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((part) => typeof part === "string");
}

export function validItems(value: unknown): value is Item[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every((item) => {
    if (!record(item) || typeof item.id !== "string" || !item.id || ids.has(item.id)) return false;
    ids.add(item.id);
    return typeof item.name === "string" && !!item.name.trim() &&
      typeof item.quantity === "string" && typeof item.evidence === "string" &&
      (CATEGORIES as readonly unknown[]).includes(item.category) &&
      (ZONES as readonly unknown[]).includes(item.zone) &&
      ["urgent", "soon", "ok"].includes(String(item.status)) &&
      ["printed_date", "typical_shelf_life", "visual_freshness"].includes(String(item.date_source)) &&
      ["low", "medium", "high"].includes(String(item.confidence)) &&
      Number.isInteger(item.days_left) && nonnegative(item.days_left) &&
      nonnegative(item.est_weight_g) && nonnegative(item.co2e_kg) &&
      record(item.center) && nonnegative(item.center.x) && item.center.x <= 1 &&
      nonnegative(item.center.y) && item.center.y <= 1;
  });
}

export function validPlan(value: unknown): value is PlanResponse {
  if (!record(value) || !Array.isArray(value.days) || !value.days.length ||
      !strings(value.shopping_list) || typeof value.tip !== "string" ||
      !nonnegative(value.total_co2e_rescued_kg)) return false;
  const indexes = new Set<number>();
  return value.days.every((day) => {
    if (!record(day) || !nonnegative(day.day_index) || !Number.isInteger(day.day_index) ||
        day.day_index < 1 || indexes.has(day.day_index)) return false;
    indexes.add(day.day_index);
    return typeof day.label === "string" && typeof day.dish === "string" &&
      typeof day.why === "string" && strings(day.uses_item_ids) &&
      strings(day.missing_ingredients) && strings(day.steps) &&
      nonnegative(day.minutes) && nonnegative(day.co2e_rescued_kg);
  });
}

export const MANUAL_UNKNOWN_DATE = "No use-first estimate";

export function hasUnknownManualDate(item: Item): boolean {
  return item.id.startsWith("manual-") && item.evidence === MANUAL_UNKNOWN_DATE;
}

function readState(): FridgeState {
  const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
  if (!record(raw) || !validItems(raw.items)) return EMPTY;
  const photoUrl = typeof raw.photoUrl === "string" &&
    (raw.photoUrl === "/demo/fridge.jpg" || /^data:image\/(jpeg|png|webp);base64,/.test(raw.photoUrl))
    ? raw.photoUrl : null;
  const analyzedAt = typeof raw.analyzedAt === "string" && Number.isFinite(Date.parse(raw.analyzedAt))
    ? raw.analyzedAt : null;
  return {
    photoUrl,
    items: raw.items,
    plan: validPlan(raw.plan) ? raw.plan : null,
    rescued: record(raw.rescued) && nonnegative(raw.rescued.kg) && nonnegative(raw.rescued.co2e_kg)
      ? { kg: raw.rescued.kg, co2e_kg: raw.rescued.co2e_kg } : EMPTY.rescued,
    analyzedAt,
    scanNotes: typeof raw.scanNotes === "string" ? raw.scanNotes.slice(0, 1600) : "",
  };
}

export function useFridgeStore() {
  const [state, setState] = useState(EMPTY);
  const [ready, setReady] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try { setState(readState()); }
      catch { setStorageWarning("Saved inventory could not be loaded."); }
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        window.localStorage.setItem(KEY, JSON.stringify(state));
      } catch {
        // Keep the current session usable when storage is blocked or full.
        setStorageWarning("This browser could not save changes. Keep this page open to retain your session.");
      }
    });
    return () => { active = false; };
  }, [ready, state]);

  return { state, setState, ready, storageWarning };
}
