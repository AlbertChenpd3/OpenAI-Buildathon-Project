# FridgeTwin: Frozen Contracts (v1)

**The code is the source of truth.** This file explains it. If this file and the code ever disagree, the code in `web/src/lib/` wins. Shapes change only with the whole team's agreement (guardian: Backend).

| Contract | Source of truth |
|---|---|
| All data types, zones, categories, component props | `web/src/lib/types.ts` 🔒 |
| Status rule, CO₂e factors, summary math, colors | `web/src/lib/rules.ts` 🔒 |
| Every browser → server call, demo mode, reminders, image resize | `web/src/lib/api.ts` 🔒 |
| OpenAI JSON Schemas | `web/src/lib/server/schemas.ts` (Backend) |
| OpenAI prompts | `web/src/lib/server/prompts.ts` (Backend) |
| Demo data | `web/public/demo/analyze.json`, `plan.json` (Backend), `zones.json`, `fridge.jpg` (3D) |

---

## 1. Zones (shared by AI, 2D view and 3D view)

Seen from the front with the door open:

| zone | meaning |
|---|---|
| `freezer` | freezer compartment (if visible) |
| `top_left`, `top_right` | top shelf, left/right half |
| `middle_left`, `middle_right` | middle shelf |
| `bottom_left`, `bottom_right` | lowest shelf above the drawers |
| `crisper` | vegetable/fruit drawers |
| `door_upper`, `door_lower` | door shelves, upper/lower half |

If a fridge has fewer shelves, the model maps each item to the nearest zone.

## 2. Item (what `/api/analyze` returns and the client stores)

| Field | Type | Who sets it |
|---|---|---|
| `id` | string slug, e.g. `baby-spinach-1` | server |
| `name` | short English name | model |
| `category` | one of 18 categories (see `CATEGORIES`) | model |
| `quantity` | string, e.g. "1 bag" | model |
| `est_weight_g` | number | model |
| `zone` | one of the 10 zones | model |
| `center` | `{x, y}`, 0–1 from the photo's top-left (approximate) | model |
| `days_left` | integer ≥ 0 (0 = looks spoiled) | model |
| `date_source` | `printed_date` · `typical_shelf_life` · `visual_freshness` | model |
| `evidence` | ≤ 12 words | model |
| `confidence` | `low` · `medium` · `high` | model |
| `status` | `urgent` · `soon` · `ok` | server/client via `rules.ts` |
| `co2e_kg` | number | server/client via `rules.ts` |

## 3. `POST /api/analyze` (called only via `analyzeFridge(dataUrl)`)

- **Request:** `{ image: "data:image/jpeg;base64,...", today: "YYYY-MM-DD" }`. The client resizes to ≤1280 px JPEG first, and `today` is the **client's local date**, so the server's UTC clock never shifts "days left".
- **Response:** `{ snapshot_id, analyzed_at, items: Item[], summary: { item_count, urgent_count, soon_count, kg_at_risk, co2e_at_risk_kg }, notes }`.
- The model returns `{ items: [...model fields...], notes }` under a strict JSON Schema (`ANALYZE_SCHEMA`). The server adds `id`, `status`, `co2e_kg` and `summary`, and clamps `center` to 0–1.

## 4. `POST /api/plan` (called only via `planMeals(items, preferences)`)

- **Request:** `{ items: Item[], days: 3, servings: 2, preferences: "", today: "YYYY-MM-DD" }`. The model only sees `id, name, quantity, days_left, status` for each item.
- **Response:** `{ days: PlanDay[], shopping_list: string[], tip: string, total_co2e_rescued_kg }`.
- **PlanDay:** `{ day_index, label ("Tonight"/"Tomorrow"/weekday), dish, uses_item_ids, missing_ingredients (≤2), minutes, steps (4–6), why, co2e_rescued_kg }`.
- The server drops unknown ids. `co2e_rescued_kg` counts each non-ok item once, on the first day it's used.

## 5. `POST /api/notify` (called only via `scheduleReminders(reminders)`)

- **Request:** `{ reminders: { title, message, at_unix }[] }`. `at_unix` is in seconds; `0` = send now.
- **Response:** `{ scheduled, failed }`.
- `buildReminders(plan, items)` builds them in the **user's local time zone**: one push now (for the stage) plus one at 17:00 on each plan day that hasn't passed yet.
- The server sends via ntfy JSON publishing (POST `https://ntfy.sh`, `delay` = unix seconds), which avoids header-encoding problems with emoji. The topic comes from env `NTFY_TOPIC`. It must be random and is **never committed** (ntfy topics are public to anyone who knows the name).

## 6. Status + CO₂e rules (`rules.ts`)

- `statusOf(d)`: `d ≤ 1` → `urgent` (red) · `2–3` → `soon` (amber) · `≥ 4` → `ok` (green).
- `co2eOf(category, grams)` = kg × `CO2E_PER_KG[category]`. The factors are rounded global means from Poore & Nemecek (2018) / Our World in Data; yogurt, cooked leftovers, drinks and condiments are team assumptions.
- `withDerived(item)` recomputes `status` and `co2e_kg` after an edit. `summarize(items)` gives the Impact numbers.
- Screen wording: "emissions embedded in food that's at risk of being thrown away" (an estimate).

## 7. `web/public/demo/zones.json` (3D calibrates; `loadZones()` reads it)

```json
{
  "photo_url": "/demo/fridge.jpg",
  "splat_url": "/fridge.spz",
  "splat_transform": { "position": [0, 0, 0], "quaternion": [1, 0, 0, 0], "scale": 1 },
  "camera": { "position": [0, 0, 2.2], "target": [0, 0, 0], "max_azimuth_deg": 25, "max_polar_offset_deg": 15 },
  "zones": { "freezer": [0, 0.95, 0], "top_left": [-0.25, 0.55, 0], "...": "one [x,y,z] per zone" }
}
```

The values are placeholders until calibrated in `?calibrate=1`. `quaternion [1,0,0,0]` flips the splat 180° around X (many splats load upside-down); `[0,0,0,1]` = no rotation.

## 8. Client API (`web/src/lib/api.ts`): the only door between browser and server

| Function | Does |
|---|---|
| `analyzeFridge(dataUrl)` | → `AnalyzeResponse` (demo: `/demo/analyze.json` after 1.5 s) |
| `planMeals(items, preferences?, days=3, servings=2)` | → `PlanResponse` (demo: `/demo/plan.json`) |
| `scheduleReminders(reminders)` | → `{ scheduled, failed }` (always real) |
| `buildReminders(plan, items, now?)` | → `Reminder[]` in local time |
| `loadZones()` | → `ZonesConfig` |
| `resizeImage(file)` / `urlToDataUrl(url)` | → ≤1280 px JPEG data URL |
| `isDemoMode()` / `setDemoMode(on)` | `?demo=1` / `?demo=0` override; else localStorage `fridgetwin.demo` |
| `localToday()` | the user's local `YYYY-MM-DD` |

## 9. 3D component contract

```tsx
// Frontend (page.tsx):
const FridgeScene = dynamic(() => import("@/components/three/FridgeScene"), { ssr: false });
<div className="h-[70vh]"><FridgeScene items={items} photoUrl={photoUrl} /></div>

// 3D (components/three/FridgeScene.tsx):
export default function FridgeScene({ items, photoUrl }: FridgeSceneProps) { /* fills parent */ }
// It reads ?calibrate=1 and ?flat=1 from window.location itself.
```

## 10. Models

`OPENAI_VISION_MODEL` defaults to `gpt-6.2-sol` and `OPENAI_PLAN_MODEL` to `gpt-6-luna` (both IDs are listed in the installed openai SDK v7.71). Override them in `web/.env.local`.
