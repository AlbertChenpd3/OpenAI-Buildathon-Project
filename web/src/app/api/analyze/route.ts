// Owner: Backend. POST /api/analyze: fridge photo → inventory (CONTRACTS.md §3).
import { NextResponse } from "next/server";
import type { AnalyzeRequest, AnalyzeResponse, Item } from "@/lib/types";
import { statusOf, co2eOf, summarize } from "@/lib/rules";
import { structured, VISION_MODEL, openAIErrorMessage } from "@/lib/server/openai";
import { ANALYZE_SCHEMA } from "@/lib/server/schemas";
import { ANALYZE_PROMPT } from "@/lib/server/prompts";

export const maxDuration = 60;

type RawItem = Omit<Item, "id" | "status" | "co2e_kg">;

const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0.5));
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "item";

export async function POST(req: Request) {
  try {
    const { image, today } = (await req.json().catch(() => null) ?? {}) as Partial<AnalyzeRequest>;
    if (typeof image !== "string" || !image.startsWith("data:image/")) {
      return NextResponse.json({ error: "Body must include `image` as a data:image/... URL" }, { status: 400 });
    }
    const day = today || new Date().toISOString().slice(0, 10);

    const out = await structured<{ items: RawItem[]; notes: string }>({
      model: VISION_MODEL,
      system: ANALYZE_PROMPT,
      user: [
        { type: "input_text", text: `Today is ${day}. Inventory this fridge.` },
        { type: "input_image", image_url: image, detail: "high" },
      ],
      name: "fridge_analysis",
      schema: ANALYZE_SCHEMA,
    });

    const items: Item[] = out.items.map((raw, i) => {
      const days_left = Math.max(0, Math.round(raw.days_left));
      return {
        ...raw,
        id: `${slug(raw.name)}-${i + 1}`,
        center: { x: clamp01(raw.center.x), y: clamp01(raw.center.y) },
        est_weight_g: Math.max(0, Math.round(raw.est_weight_g)),
        days_left,
        status: statusOf(days_left),
        co2e_kg: co2eOf(raw.category, raw.est_weight_g),
      };
    });

    const body: AnalyzeResponse = {
      snapshot_id: `snap_${Date.now()}`,
      analyzed_at: new Date().toISOString(),
      items,
      summary: summarize(items),
      notes: out.notes.trim() || (items.length === 0 ? "No identifiable food items were found in the photo." : ""),
    };
    return NextResponse.json(body);
  } catch (e) {
    const error = openAIErrorMessage(e, "Fridge analysis failed");
    console.error("[api/analyze]", error);
    return NextResponse.json({ error }, { status: 500 });
  }
}
