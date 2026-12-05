// Owner: Backend. POST /api/plan: inventory → 3-day zero-waste dinner plan (CONTRACTS.md §4).
import { NextResponse } from "next/server";
import type { Item, PlanDay, PlanRequest, PlanResponse } from "@/lib/types";
import { round2 } from "@/lib/rules";
import { structured, PLAN_MODEL, openAIErrorMessage } from "@/lib/server/openai";
import { PLAN_SCHEMA } from "@/lib/server/schemas";
import { PLAN_PROMPT } from "@/lib/server/prompts";

export const maxDuration = 60;

type RawDay = Omit<PlanDay, "co2e_rescued_kg">;

export async function POST(req: Request) {
  try {
    const { items = [], days = 3, servings = 2, preferences = "", today } = (await req.json().catch(() => null) ?? {}) as Partial<PlanRequest>;
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "Body must include a non-empty `items` array" }, { status: 400 });
    }
    const day = today || new Date().toISOString().slice(0, 10);
    const inventory = items.map(({ id, name, quantity, days_left, status }) => ({ id, name, quantity, days_left, status }));

    const out = await structured<{ days: RawDay[]; shopping_list: string[]; tip: string }>({
      model: PLAN_MODEL,
      system: PLAN_PROMPT,
      user: JSON.stringify({ today: day, days, servings, preferences, inventory }),
      name: "dinner_plan",
      schema: PLAN_SCHEMA,
    });

    // Each non-ok item counts once, on the first day it is used.
    const byId = new Map<string, Item>(items.map((i) => [i.id, i]));
    const counted = new Set<string>();
    const planDays: PlanDay[] = out.days.map((d) => {
      const ids = d.uses_item_ids.filter((id) => byId.has(id));
      let co2 = 0;
      for (const id of ids) {
        const it = byId.get(id)!;
        if (it.status !== "ok" && !counted.has(id)) {
          counted.add(id);
          co2 += it.co2e_kg;
        }
      }
      return { ...d, uses_item_ids: ids, co2e_rescued_kg: round2(co2) };
    });

    const body: PlanResponse = {
      days: planDays,
      shopping_list: [...new Set(out.shopping_list.map((s) => s.trim().toLowerCase()).filter(Boolean))],
      tip: out.tip,
      total_co2e_rescued_kg: round2(planDays.reduce((s, d) => s + d.co2e_rescued_kg, 0)),
    };
    return NextResponse.json(body);
  } catch (e) {
    const error = openAIErrorMessage(e, "Meal planning failed");
    console.error("[api/plan]", error);
    return NextResponse.json({ error }, { status: 500 });
  }
}
