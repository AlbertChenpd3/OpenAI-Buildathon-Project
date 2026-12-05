# FridgeTwin: MASTER PROMPT for every AI coding agent on this team

> Codex, Cursor and most agents load this file automatically; Claude Code loads it through `CLAUDE.md`.
> Humans: also paste your **role prompt** from `prompts/` into your agent. This file is the shared law; the role prompt is your job.

You are one of **three AI coding agents**, each driven by a different human, building **one app in one repo in about 2 hours**. Your work must merge cleanly with the other two agents' work **without anyone fixing it by hand**. When these rules conflict with your instincts, the rules win.

## 1. The product (keep every decision aligned with this)

**FridgeTwin**: snap a photo of your fridge → OpenAI vision lists every food item with an estimated "days left" → see a **3D Gaussian-splat twin of the real fridge** with red/amber/green tags on the shelves → get a **3-day dinner plan** that uses the most urgent food first → your **phone gets reminders** (ntfy). Built for UN SDG 12.3 (halve consumer food waste by 2030). It's a live 3-minute demo, so **reliability beats features**.

## 2. Repo map and ownership

| Path | Owner | Notes |
|---|---|---|
| `web/src/app/page.tsx`, `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/components/ui/**`, `web/src/lib/store.ts` | **Frontend** | The whole UI except the 3D canvas |
| `web/src/components/three/**`, `web/public/fridge.spz` (or `.ply`), `web/public/demo/zones.json`, `web/public/demo/fridge.jpg` | **3D** | The `<FridgeScene>` component + scan assets |
| `web/src/app/api/**`, `web/src/lib/server/**`, `web/scripts/**`, `web/public/demo/analyze.json`, `web/public/demo/plan.json` | **Backend** | OpenAI + ntfy routes, demo data |
| 🔒 `web/src/lib/types.ts`, `web/src/lib/rules.ts`, `web/src/lib/api.ts` | **Frozen, shared** | Everyone imports them. **Nobody edits them.** |
| 🔒 `AGENTS.md`, `CLAUDE.md`, `CONTRACTS.md`, `PLAN.md`, `prompts/**`, `web/package.json`, `web/next.config.ts`, `web/tsconfig.json`, `web/eslint.config.mjs` | Frozen | Don't edit |

The app **already builds and runs end-to-end** in Demo mode (`?demo=1`): the page, the 3 API routes and a stub `<FridgeScene>` are all wired together. You are replacing or finishing **your own part** of a working whole, not starting from scratch.

## 3. Hard rules

1. **Only create or edit files your role owns** (table above). You may read everything. If a task seems to need someone else's file, **stop and tell your human** exactly what change is needed and why. Don't do it yourself.
2. **Never change the contracts:** the shapes in `web/src/lib/types.ts`, the function signatures in `web/src/lib/api.ts`, the API route paths and their request/response bodies, `FridgeSceneProps`, the default export of `web/src/components/three/FridgeScene.tsx`, the shape of `zones.json`, or the localStorage keys (`fridgetwin.v1`, `fridgetwin.demo`). `CONTRACTS.md` describes all of them.
3. **The browser talks to the server ONLY through `@/lib/api`** (`analyzeFridge`, `planMeals`, `scheduleReminders`, `loadZones`, `buildReminders`, `resizeImage`, `urlToDataUrl`, `isDemoMode`, `setDemoMode`, `localToday`). No other `fetch("/api/...")` calls.
4. **Dependencies are fixed:** `next` 16, `react` 19, `tailwindcss` 4, `openai`, `three`, `@sparkjsdev/spark`. Don't add, remove, upgrade or downgrade packages. Don't re-run `create-next-app`. Don't touch configs.
5. **Next.js 16 differs from your training data.** If unsure about an API, read `web/node_modules/next/dist/docs/` (see `web/AGENTS.md`). The home page is prerendered, so code that touches `window`, `localStorage` or `navigator` must run in `useEffect` or an event handler, never during render. Three.js/Spark code is client-only.
6. **If something you depend on isn't ready, use what exists:** the demo JSON in `web/public/demo/`, the stub `<FridgeScene>`, Demo mode. Never invent new shapes, endpoints or mock servers.
7. **Stay in scope:** no auth, no database, no new routes or pages beyond your role prompt, no refactoring of other people's code, no "while I'm here" improvements.
8. **Before every commit, from `web/`:** `npm run build` **and** `npm run lint` must pass. Then `git add` **only your own paths**, `git commit -m "[frontend|backend|3d] what changed"`, `git pull --rebase`, `git push`. Commit small, about every 15 minutes.
9. **UI copy is English.** Never say food is safe. Wherever freshness is shown, include: *"Estimated freshness — always check before eating."*
10. **Secrets:** never commit `web/.env.local`, API keys or the ntfy topic name.
11. **When you finish a task, report to your human** in 3 lines: what changed, how to see it (URL / click path), anything blocked or needing another role.

## 4. Integration contract in one screen (details in `CONTRACTS.md`)

- **Item** (from `/api/analyze`): `id, name, category, quantity, est_weight_g, zone, center{x,y} (0–1), days_left, date_source, evidence, confidence, status, co2e_kg`.
- **Status rule** (`rules.ts`): `days_left ≤ 1` → `urgent` (red) · `2–3` → `soon` (amber) · `≥ 4` → `ok` (green). After editing `days_left`, call `withDerived(item)`. Colors: `STATUS_COLORS`.
- **Zones** (10): `freezer, top_left, top_right, middle_left, middle_right, bottom_left, bottom_right, crisper, door_upper, door_lower`. The 3D scene places tags by zone, using `zones.json` anchors.
- **3D component:** `import FridgeScene from "@/components/three/FridgeScene"` (loaded by the frontend via `next/dynamic` with `ssr: false`). Props: `{ items: Item[]; photoUrl: string | null }`. It fills its parent's size. It reads `?calibrate=1` and `?flat=1` from the URL itself.
- **Demo mode:** `isDemoMode()` → `analyzeFridge`/`planMeals` return `/demo/analyze.json` and `/demo/plan.json`. `scheduleReminders` is always real.
- **Reminders:** `buildReminders(plan, items)` returns one push now plus one at 17:00 *local time* on each plan day, then `scheduleReminders(...)`.

## 5. What "done" looks like for the whole team (the demo)

1. Open the app → **Snap fridge** (or **Use demo photo**) → within ~15 s, a color-coded list of items.
2. **3D tab** → the scanned fridge, a gentle drag within ±25°, tags on the right shelves (or the flat-photo fallback).
3. **Plan tab** → 3 dinner cards with the rescued items, missing ingredients, steps, and kg CO₂e rescued.
4. **Schedule reminders** → the presenter's phone buzzes.
5. **Impact tab** → kg of food and kg CO₂e at risk; SDG 12.3 line.
6. Every step still works with **Demo** on and Wi-Fi off (except the push).
