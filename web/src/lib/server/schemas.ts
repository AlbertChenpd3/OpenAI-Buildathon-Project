// Owner: Backend. Strict JSON Schemas for OpenAI Structured Outputs (mirrors CONTRACTS.md §3-4).
import { CATEGORIES, ZONES } from "../types";

export const ANALYZE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items", "notes"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "category",
          "quantity",
          "est_weight_g",
          "zone",
          "center",
          "days_left",
          "date_source",
          "evidence",
          "confidence",
        ],
        properties: {
          name: { type: "string", description: "Short specific English name, e.g. 'Baby spinach'" },
          category: { type: "string", enum: [...CATEGORIES] },
          quantity: { type: "string" },
          est_weight_g: { type: "number" },
          zone: { type: "string", enum: [...ZONES] },
          center: {
            type: "object",
            additionalProperties: false,
            required: ["x", "y"],
            properties: { x: { type: "number" }, y: { type: "number" } },
          },
          days_left: { type: "integer" },
          date_source: { type: "string", enum: ["printed_date", "typical_shelf_life", "visual_freshness"] },
          evidence: { type: "string" },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
        },
      },
    },
    notes: { type: "string" },
  },
} as const;

export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["days", "shopping_list", "tip"],
  properties: {
    days: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["day_index", "label", "dish", "uses_item_ids", "missing_ingredients", "minutes", "steps", "why"],
        properties: {
          day_index: { type: "integer" },
          label: { type: "string" },
          dish: { type: "string" },
          uses_item_ids: { type: "array", items: { type: "string" } },
          missing_ingredients: { type: "array", items: { type: "string" } },
          minutes: { type: "integer" },
          steps: { type: "array", items: { type: "string" } },
          why: { type: "string" },
        },
      },
    },
    shopping_list: { type: "array", items: { type: "string" } },
    tip: { type: "string" },
  },
} as const;
