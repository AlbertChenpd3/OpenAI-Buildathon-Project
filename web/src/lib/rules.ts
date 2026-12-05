// SHARED + FROZEN. Owner: Backend. Pure functions used by both server and client.
import type { Category, Item, Status, Summary } from "./types";

// kg CO2e per kg of food, rounded from Poore & Nemecek (2018) via Our World in Data (global means).
// Entries marked "assumption" are team estimates, not from the dataset.
export const CO2E_PER_KG: Record<Category, number> = {
  leafy_greens: 0.5,
  vegetables: 0.5,
  tomatoes: 2.1,
  fruit: 0.6,
  berries: 1.5,
  milk: 3.2,
  yogurt: 3.2, // assumption: ~ milk
  cheese: 23.9,
  eggs: 4.7,
  poultry: 9.9,
  pork: 12.3,
  beef_lamb: 33, // conservative: dairy-herd beef
  fish_seafood: 13.6,
  tofu: 3.2,
  cooked_leftovers: 2.0, // assumption
  bread_grains: 1.6,
  drinks: 1.0, // assumption
  condiments_other: 1.0, // assumption
};

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** <=1 day: urgent (red) · 2-3 days: soon (amber) · >=4 days: ok (green) */
export function statusOf(daysLeft: number): Status {
  if (daysLeft <= 1) return "urgent";
  if (daysLeft <= 3) return "soon";
  return "ok";
}

export function co2eOf(category: Category, weightG: number): number {
  return round2((Math.max(0, weightG) / 1000) * (CO2E_PER_KG[category] ?? 1));
}

/** Recompute derived fields after days_left changes (e.g. the user edits it in the UI). */
export function withDerived<T extends Omit<Item, "status" | "co2e_kg">>(item: T): T & Pick<Item, "status" | "co2e_kg"> {
  return { ...item, status: statusOf(item.days_left), co2e_kg: co2eOf(item.category, item.est_weight_g) };
}

export function summarize(items: Item[]): Summary {
  const atRisk = items.filter((i) => i.status !== "ok");
  return {
    item_count: items.length,
    urgent_count: items.filter((i) => i.status === "urgent").length,
    soon_count: items.filter((i) => i.status === "soon").length,
    kg_at_risk: round2(atRisk.reduce((s, i) => s + i.est_weight_g, 0) / 1000),
    co2e_at_risk_kg: round2(atRisk.reduce((s, i) => s + i.co2e_kg, 0)),
  };
}

export const STATUS_COLORS: Record<Status, string> = {
  urgent: "#ef4444", // red-500
  soon: "#f59e0b", // amber-500
  ok: "#22c55e", // green-500
};
