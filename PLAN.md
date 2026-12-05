# FridgeTwin: 2-Hour Build Plan (3 people, AI-assisted)

> **Snap your fridge → see a 3D twin with expiry tags → get a 3-day "eat-this-first" dinner plan → your phone reminds you.**
> Primary goal: **SDG 12.3**, halve per-capita food waste at the retail and consumer level by 2030. Secondary: SDG 13 (climate).

**Design rule:** the repo starts as a **working end-to-end skeleton** (Demo mode runs today). Each person's AI upgrades its own part, so at every minute we have something we can demo, and the flashy parts (3D, live push) can fail without killing the demo.

| File | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | **Master prompt**: shared rules every AI must follow (auto-loaded by Codex/Cursor; by Claude Code via `CLAUDE.md`) |
| [prompts/01_FRONTEND.md](prompts/01_FRONTEND.md) · [02_BACKEND.md](prompts/02_BACKEND.md) · [03_3D.md](prompts/03_3D.md) | **Role prompts**: each person pastes theirs into their AI |
| [CONTRACTS.md](CONTRACTS.md) | Frozen data shapes, prompts, zones, CO₂e factors (mirrors the code in `web/src/lib/`) |

---

## 0. How we work with three AIs without drifting

1. **One person pushes this whole folder to the repo now** (unzip into your clone → `git add -A && git commit -m "FridgeTwin skeleton + plan" && git push`). Everyone `git pull`s.
2. Everyone runs: `cd web && npm install && cp .env.example .env.local && npm run dev` → open http://localhost:3000/?demo=1 → **Use demo photo**. You should see 9 items, a zone map, a 3-day plan.
3. Open your AI tool **at the repo root** (so it sees `AGENTS.md` / `CLAUDE.md`) and paste your role prompt from `prompts/`.
4. The guardrails that keep the 3 AIs compatible:
   - **Frozen shared code** (`web/src/lib/types.ts`, `rules.ts`, `api.ts`) defines every shape and every browser→server call. Nobody edits it.
   - **Strict file ownership.** Each AI edits only its role's files, so merges never conflict.
   - **The integration already exists** (page ↔ API routes ↔ `<FridgeScene>` stub). Each role replaces its own stub; nothing has to be "hooked up" at the end.
   - **Every commit must pass** `npm run build` + `npm run lint`.
5. If an AI says it needs to change a shared file or someone else's file: **stop**, post it in the team chat, and let the owner decide.

## 1. What the judges will see (3-minute demo)

| # | Moment | On screen | Why it lands |
|---|---|---|---|
| 1 | Hook | "Each of us throws away ~79 kg of food a year, at home." | Real UN number |
| 2 | Snap | Fridge photo → GPT vision returns ~10 items with days left, color-coded | Real OpenAI vision + Structured Outputs |
| 3 | 3D twin | Gaussian-splat scan of the *real* fridge, red/amber/green tags on the shelves | The "whoa" moment |
| 4 | Plan | 3 dinner cards that use the red items first, plus CO₂e rescued | Practical and personal |
| 5 | Remind | "Schedule reminders" → the presenter's phone buzzes on stage | Physical proof |
| 6 | Impact | "This fridge: X kg of food / Y kg CO₂e at risk this week" | Ties back to SDG 12.3 |

## 2. Locked scope decisions

| Decision | Why |
|---|---|
| One Next.js 16 app in `web/` (API routes = backend). No separate server. | One deploy, no CORS |
| No DB, no auth. Inventory in `localStorage`; demo data in `web/public/demo/`. | Saves ~40 min |
| OpenAI vision + Structured Outputs (`gpt-6.2-sol`) does detection, expiry and shelf zone in **one call**; planning on `gpt-6-luna`. | One call does it all |
| 3D = Scaniverse phone scan (`.spz`) rendered with **Spark** (Three.js), camera locked to ±25°. | Processed on-device; the locked camera hides holes |
| **Tags are anchored by fridge zone** (10 zones, hand-calibrated 3D anchors), not by 2D→3D projection. | Makes 3D feasible in 2 h |
| Phone reminders via **ntfy.sh** (one HTTP call, scheduled delivery). | A real push in 5 min |
| Status and CO₂e are computed in code (`rules.ts`), not by the model. | Deterministic, explainable |

**Cut list:** login, database, barcode scanning, YOLO/training, single-photo 3DGS on a GPU, 2D→3D projection math, native app/PWA push.

## 3. Roles

| | Frontend | Backend | 3D / Modeling |
|---|---|---|---|
| **AI builds** | The whole UI: tabs, snap/upload, list, plan cards, reminders button, impact, demo toggle | Make the (already written) OpenAI + ntfy routes work for real, tune prompts, save the demo JSON | `<FridgeScene>`: Spark splat, locked camera, floating tags, flat fallback, calibrate mode |
| **Human does** | Reviews the UI on phone + laptop widths | API key + `.env.local`, ntfy on the presenter's phone, Vercel deploy, **slides + demo script** | Fridge photo, **Scaniverse scan**, zone calibration |
| **Owns** | `page.tsx`, `layout.tsx`, `globals.css`, `components/ui/**`, `lib/store.ts` | `app/api/**`, `lib/server/**`, `scripts/**`, `public/demo/{analyze,plan}.json` | `components/three/**`, `public/fridge.spz`, `public/demo/{zones.json,fridge.jpg}` |
| **Done by** | Full UI on demo data by T+50 | Real API working by T+40; demo JSON by T+55 | Photo by T+10, scan by T+35, calibrated by T+70 |

## 4. 120-minute timeline

| Time | Frontend | Backend | 3D / Modeling |
|---|---|---|---|
| **T+0–10** | Push skeleton; `npm install`; paste role prompt | `.env.local` (key + ntfy topic); paste role prompt | **Go to the fridge:** photo → commit `public/demo/fridge.jpg`; start the scan |
| **T+10–35** | AI builds shell, Fridge tab, Plan tab | AI runs `scripts/smoke.sh` on the real photo, fixes, tunes the analyze prompt | Scan → export `.spz` → commit; paste role prompt; AI builds scene + fallback |
| **T+35** ⛳ | **Checkpoint 1:** Is there a splat file? Does the real analyze return sensible JSON? Apply §5. | | |
| **T+35–65** | 3D tab container, Impact tab, polish | Plan prompt tune; **save real demo JSON**; verify phone push | AI: tags, locked camera; human: calibrate zones (`?calibrate=1`) → commit `zones.json` |
| **T+65** ⛳ | **Checkpoint 2:** one full run on the real API, photo → push, on one laptop | | |
| **T+65–90** | Fix what Checkpoint 2 found | **Vercel deploy**; slides + script | Camera framing, label polish |
| **T+90** 🧊 | **FEATURE FREEZE: bug fixes only.** Record a 60–90 s backup screen video. | | |
| **T+95–115** | **Rehearse twice**, timed to 3:00, with a real phone push | | |
| **T+115–120** | Buffer. Phone charged + unmuted. Demo toggle one tap away. | | |

## 5. Fallback ladders (decide fast, don't negotiate)

**3D** (T+35): ✅ splat in Spark → ⚠️ no usable splat: the flat-photo fallback (tilting photo + the same tags) is the 3D view → ❌ never block anything on 3D.
**AI** (T+35): ✅ live analyze → ⚠️ slow (>20 s): low reasoning effort or a faster model via env → ⚠️ flaky: Demo mode with the saved real output. On stage: "this is the result from the photo we took at 2:10."
**Network:** phone hotspot; `npm run dev` on the laptop as backup to Vercel; the backup video as a last resort.

## 6. Demo script (3:00)

| Time | Say | Do |
|---|---|---|
| 0:00 | "The average person throws away 79 kilos of food a year at home. Not because we don't care, but because we forget what's in the fridge. SDG 12.3 says halve it by 2030." | Title slide |
| 0:25 | "So we built FridgeTwin. One photo of your fridge…" | Snap / upload the photo |
| 0:45 | "…GPT reads every item, any printed date it can see, and how fresh things look, then estimates the days left." | Scroll the color-coded list |
| 1:05 | "And this is a twin of that exact fridge: a Gaussian-splat 3D scan, with tags on the shelves where the food actually sits." | 3D tab, gentle drag |
| 1:30 | "So what should I cook?" | Plan → 3 cards |
| 1:50 | "Tonight's dinner uses the food that expires tomorrow, with two missing ingredients at most. Following the plan rescues X kilos of CO₂-equivalent." | Point at card + CO₂e |
| 2:10 | "And it reminds you, on your phone." | Schedule reminders → hold the phone up |
| 2:30 | "That's one fridge. Every household has one." | Impact tab |
| 2:45 | "Built in two hours on OpenAI vision and Structured Outputs. Thank you." | End slide |

**Stage rule:** anything hangs for more than 5 s → "let me switch to the result we captured earlier" → **Demo** toggle.

**Slides (5):** 1 Problem (79 kg/person/year; food loss & waste ≈ 8–10% of global GHG; SDG 12.3) · 2 FridgeTwin flow · 3 Live demo · 4 How it works (OpenAI vision + Structured Outputs → zones → Gaussian-splat twin → planner → ntfy) · 5 Impact & next (real numbers from the Impact tab; next: receipt import, household sharing, community fridges).

## 7. Risks

| Risk | Mitigation |
|---|---|
| Splat looks bad (white, shiny, dark) | Door fully open, lights on, slow arc, crop in Scaniverse; locked camera; flat fallback |
| Splat upside-down / tiny / off-center | Calibrate mode: **Flip splat**, **Use current camera**, then copy into `zones.json` |
| Model invents items / misreads dates | Prompt: visible food only, printed dates first, conservative; UI: "estimate", editable days |
| Phone doesn't buzz | `smoke.sh` tests it by T+60; turn off Focus/Silent; priority 5 for the demo push |
| AIs drift apart | Frozen shared files, strict ownership, build+lint before every commit, `AGENTS.md` auto-loaded |
| Merge conflicts | Each role touches disjoint files; `git pull --rebase` before every push |
| Live API slow on stage | Pre-warm one call before going up; Demo mode |

## 8. Stretch (only if Checkpoint 2 is green before T+80)
`.ics` calendar export · dish thumbnails via OpenAI image generation (cached for Demo mode) · Open Food Facts Eco-Score for packaged items.

## 9. Pitch facts (sourced)
- Households waste **79 kg of food per person per year**; total food waste was **1.05 billion tonnes** in 2022, about **19%** of the food available to consumers. Source: UNEP Food Waste Index Report 2024 ([UN News](https://news.un.org/en/story/2024/03/1148036)).
- Food loss and waste account for roughly **8–10% of global greenhouse-gas emissions** (UNEP, same report).
- CO₂e factors: rounded from Poore & Nemecek (2018) via [Our World in Data](https://ourworldindata.org/grapher/ghg-per-kg-poore); some categories are team assumptions (marked in `rules.ts`). Present them as estimates.
