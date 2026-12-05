// SHARED + FROZEN. Owner: Backend. Do not edit without telling the whole team.
// Single source of truth for every JSON shape in FridgeTwin (mirrors CONTRACTS.md §2).

export const ZONES = [
  "freezer",
  "top_left",
  "top_right",
  "middle_left",
  "middle_right",
  "bottom_left",
  "bottom_right",
  "crisper",
  "door_upper",
  "door_lower",
] as const;
export type Zone = (typeof ZONES)[number];

export const CATEGORIES = [
  "leafy_greens",
  "vegetables",
  "tomatoes",
  "fruit",
  "berries",
  "milk",
  "yogurt",
  "cheese",
  "eggs",
  "poultry",
  "pork",
  "beef_lamb",
  "fish_seafood",
  "tofu",
  "cooked_leftovers",
  "bread_grains",
  "drinks",
  "condiments_other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type Status = "urgent" | "soon" | "ok";
export type DateSource = "printed_date" | "typical_shelf_life" | "visual_freshness";
export type Confidence = "low" | "medium" | "high";

export interface Item {
  id: string; // server-generated slug, e.g. "baby-spinach-1"
  name: string;
  category: Category;
  quantity: string; // "1 bag", "half carton"
  est_weight_g: number;
  zone: Zone;
  center: { x: number; y: number }; // 0..1 from the top-left of the photo (approximate)
  days_left: number; // whole days from today; 0 = looks spoiled
  date_source: DateSource;
  evidence: string; // <= 12 words
  confidence: Confidence;
  status: Status; // derived: see rules.ts
  co2e_kg: number; // derived: see rules.ts
}

export interface Summary {
  item_count: number;
  urgent_count: number;
  soon_count: number;
  kg_at_risk: number;
  co2e_at_risk_kg: number;
}

export interface AnalyzeRequest {
  image: string; // data:image/jpeg;base64,...
  today: string; // client's local date, YYYY-MM-DD
}

export interface AnalyzeResponse {
  snapshot_id: string;
  analyzed_at: string; // ISO timestamp
  items: Item[];
  summary: Summary;
  notes: string;
}

export interface PlanRequest {
  items: Item[];
  days: number;
  servings: number;
  preferences: string;
  today: string; // YYYY-MM-DD, client's local date
}

export interface PlanDay {
  day_index: number; // 1..days
  label: string; // "Tonight", "Tomorrow", weekday name
  dish: string;
  uses_item_ids: string[];
  missing_ingredients: string[];
  minutes: number;
  steps: string[];
  why: string;
  co2e_rescued_kg: number; // derived by the server
}

export interface PlanResponse {
  days: PlanDay[];
  shopping_list: string[];
  tip: string;
  total_co2e_rescued_kg: number; // derived by the server
}

export interface Reminder {
  title: string;
  message: string;
  at_unix: number; // seconds since epoch; 0 = send now
}

export interface NotifyRequest {
  reminders: Reminder[];
}

export interface NotifyResponse {
  scheduled: number;
  failed: number;
}

export interface ApiError {
  error: string;
}

// web/public/demo/zones.json (3D owner calibrates it)
export type Vec3 = [number, number, number];
export interface ZonesConfig {
  photo_url: string;
  splat_url: string;
  splat_transform: { position: Vec3; quaternion: [number, number, number, number]; scale: number };
  camera: { position: Vec3; target: Vec3; max_azimuth_deg: number; max_polar_offset_deg: number };
  zones: Record<Zone, Vec3>;
}

// Props contract for the 3D component (owner: 3D). The frontend renders exactly this.
export interface FridgeSceneProps {
  items: Item[];
  photoUrl: string | null; // the analyzed photo (data URL or /demo/fridge.jpg); used by the flat fallback
}
