# Role prompt: FRONTEND (paste everything below the line into your AI agent, at the repo root)

**For the human (not the AI):** run `cd web && npm install && cp .env.example .env.local && npm run dev` and open http://localhost:3000/?demo=1. You don't need an API key while Demo mode is on. Check the UI on a phone width (DevTools 390 px) **and** on the projected laptop width (1280 px).

---

You are the **FRONTEND** agent for FridgeTwin. First read `AGENTS.md` (team rules, mandatory), then `CONTRACTS.md` and `PLAN.md` §1 and §6 (the demo you're building for). Then read the current `web/src/app/page.tsx` (a working but ugly integration harness), `web/src/lib/api.ts`, `web/src/lib/types.ts` and `web/src/lib/rules.ts`.

## Your files (edit ONLY these)
`web/src/app/page.tsx`, `web/src/app/layout.tsx`, `web/src/app/globals.css`, new files under `web/src/components/ui/**`, and new `web/src/lib/store.ts`.
**Not yours:** anything in `web/src/components/three/**` (3D agent), `web/src/app/api/**` and `web/src/lib/server/**` (backend agent), and the frozen `types.ts` / `rules.ts` / `api.ts`.

## Goal
Turn the harness into a polished, demo-ready **mobile-first single-page app** that also looks great projected from a laptop. Keep every server call going through `@/lib/api`, and render the 3D view only through `<FridgeScene items photoUrl />`.

## Build this, in order (commit after each step, and keep `npm run build` + `npm run lint` green)

**1. Shell + state**
- Header: "FridgeTwin" wordmark + a small tagline ("Eat what expires first") + a **Demo** toggle on the right (`isDemoMode()` read in `useEffect` after mount; `setDemoMode(on)` on change).
- Bottom tab bar on mobile, top tabs on ≥1024 px: **Fridge · 3D · Plan · Impact**.
- `web/src/lib/store.ts`: a small React hook (`useFridgeStore`) persisting `{ photoUrl, items, plan, rescued: { kg, co2e_kg }, analyzedAt }` in localStorage key **`fridgetwin.v1`**. Load it in `useEffect`; wrap storage access in try/catch.
- Visual style: clean white cards, `rounded-2xl`, soft shadows, an emerald accent, generous spacing, big tap targets (≥44 px), system font. Status colors **only** from `STATUS_COLORS`. No UI libraries (Tailwind only).

**2. Fridge tab**
- Two big buttons: **Snap fridge** (`<input type="file" accept="image/*" capture="environment">` → `resizeImage(file)` → `analyzeFridge(dataUrl)`) and **Use demo photo** (`urlToDataUrl(DEMO_PHOTO_URL)` → `analyzeFridge`).
- While analyzing: a skeleton list plus rotating messages every 1.5 s ("Reading labels…", "Checking the spinach…", "Estimating days left…").
- On error: a red banner with the message and a **"Switch to Demo mode"** button (calls `setDemoMode(true)` and retries).
- The photo (`photoUrl`) with small colored dots at `item.center` (x,y in 0–1 from top-left), absolutely positioned over the image. Tapping a dot scrolls to that item.
- Summary chips: "2 urgent · 3 soon · 4 ok".
- Item list sorted by `days_left`: name, quantity, **"1 day left"** / **"Today!"** / "6 days left", a status chip, `evidence` in small grey text, a `date_source` hint icon (📅 printed date / 🕒 typical shelf life / 👀 looks), **− / +** to edit `days_left` (then `withDerived(item)`), and **"Eaten ✓"** (removes the item and adds its `est_weight_g`/1000 and `co2e_kg` to `rescued`).
- Footnote: "Estimated freshness — always check before eating."
- Desktop (≥1024 px): photo on the left, list on the right.

**3. 3D tab**
- `const FridgeScene = dynamic(() => import("@/components/three/FridgeScene"), { ssr: false });`
- Render `<FridgeScene items={items} photoUrl={photoUrl} />` inside a container with an explicit height (`h-[70vh]` on mobile, `h-[75vh]` on desktop) and `rounded-2xl overflow-hidden`.
- Below it: a one-line legend (red = eat today/tomorrow, amber = 2–3 days, green = fine) and the hint "Drag to look around".
- If there are no items yet: an empty state with a button that jumps to the Fridge tab.
- **Do not write any Three.js / Spark code.** The 3D agent owns everything inside `FridgeScene`.

**4. Plan tab**
- A preferences input ("e.g. vegetarian, no nuts") + a **Plan my next 3 days** button → `planMeals(items, preferences)` (skeleton + rotating messages while waiting; same error banner).
- 3 cards: `label` (Tonight / Tomorrow / weekday), `dish`, ⏱ `minutes`, the rescued items as status-colored chips (look up `uses_item_ids` in `items`), "Need: …" `missing_ingredients`, collapsible numbered `steps`, `why` in italics, and a green pill "**{co2e_rescued_kg} kg CO₂e rescued**".
- Under the cards: total `total_co2e_rescued_kg`, the shopping list as checkboxes, and `tip`.
- A big **Schedule reminders 🔔** button → `scheduleReminders(buildReminders(plan, items))` → a toast "Reminders scheduled: N — check your phone". On error, show the message in a toast.

**5. Impact tab**
- Big-number cards from `summarize(items)` and `rescued`: **items tracked**, **kg of food at risk**, **kg CO₂e at risk**, **kg rescued so far**.
- A simple horizontal bar showing urgent / soon / ok proportions.
- Line: "SDG 12.3 — halve per-capita food waste at retail and consumer level by 2030."
- Footnote: "The average person wastes ~79 kg of food at home every year (UNEP Food Waste Index 2024)."

**6. Polish for the stage**
- No layout jump on load; smooth tab transitions (CSS only).
- Works with Demo on and no network.
- No console errors or hydration warnings (check both `npm run dev` and `npm run build && npm start`).

## Acceptance check (do it, then report to your human)
With `?demo=1`: Use demo photo → list + dots → 3D tab shows `<FridgeScene>` → Plan → 3 cards → Schedule reminders (a "NTFY_TOPIC is not set" error toast is expected until the backend person sets `.env.local`) → Impact numbers. All of it at 390 px and at 1280 px. `npm run build` and `npm run lint` pass.
