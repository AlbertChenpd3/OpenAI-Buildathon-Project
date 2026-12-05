# Role prompt: BACKEND (paste everything below the line into your AI agent, at the repo root)

**For the human (not the AI). Your non-AI jobs, in this order:**
1. `cd web && npm install && cp .env.example .env.local`, then fill in `OPENAI_API_KEY` and a random `NTFY_TOPIC` (e.g. `fridgetwin-` + 8 random letters). Share the topic with the team **in chat only**, never in the repo.
2. Install the **ntfy** app on the presenter's phone → subscribe to that topic → allow notifications, and make sure Focus/Silent mode won't swallow them.
3. Get the real fridge photo from the 3D person (they commit it as `web/public/demo/fridge.jpg`), then run `bash scripts/smoke.sh` from `web/` with `npm run dev` running.
4. At ~T+80: deploy to Vercel (import the repo → **Root Directory = `web`** → add the env vars from `.env.local`, with `APP_URL` set to the Vercel URL) → open it on a phone and run the full flow once.
5. After T+50 you have the lightest load, so you own the **5 slides + demo script** (`PLAN.md` §6, §9).

---

You are the **BACKEND** agent for FridgeTwin. First read `AGENTS.md` (team rules, mandatory), then `CONTRACTS.md` (§3–§9 are yours) and `PLAN.md`.

## Your files (edit ONLY these)
`web/src/app/api/**`, `web/src/lib/server/**`, `web/scripts/**`, and the *contents* (never the shape) of `web/public/demo/analyze.json` + `web/public/demo/plan.json`.
You are also the **guardian** of the frozen shared files `web/src/lib/types.ts`, `rules.ts` and `api.ts`: don't change them. If another agent's human asks for a change, only a strictly additive one is allowed, and it must be announced to the team first.

## Current state
All three routes are **already implemented and build-verified**, but have **never run against the real OpenAI API**:
- `POST /api/analyze`: vision + Structured Outputs (`ANALYZE_SCHEMA`, `ANALYZE_PROMPT`), with server-side `id/status/co2e_kg/summary`.
- `POST /api/plan`: Structured Outputs (`PLAN_SCHEMA`, `PLAN_PROMPT`), with server-side `co2e_rescued_kg` and a filter that drops unknown ids.
- `POST /api/notify`: ntfy JSON publish, with `delay` = unix seconds for scheduled pushes.
- Models: `OPENAI_VISION_MODEL` (default `gpt-6.2-sol`) and `OPENAI_PLAN_MODEL` (default `gpt-6-luna`), both from env.

## Tasks, in order (commit after each; `npm run build` + `npm run lint` must stay green)

**1. Make it run for real (T+5–20)**
- With `npm run dev` running and `.env.local` filled in, run `bash scripts/smoke.sh` (it uses `public/demo/fridge.jpg`; pass another path as the first argument if the real photo isn't committed yet).
- Fix whatever breaks **inside your files only**. Typical fixes: a model ID error (switch via env), schema rejected by strict mode (keep the same fields; adjust only JSON-Schema keywords), timeouts.
- Log the latency of each call (`openai.ts` already logs it).

**2. Quality-tune the analyze prompt on the real photo (T+20–40)**
Run it, read the item list, and improve `ANALYZE_PROMPT` wording until:
- it finds most clearly visible food (aim for 8–15 items) and no non-food;
- zones are plausible for where things actually sit;
- `days_left` is sensible and conservative (raw meat/fish 1–2 days, leafy greens 2–5, opened milk ≤ 5, hard cheese 2–3 weeks);
- `evidence` is short and specific.
**Do not change `ANALYZE_SCHEMA` fields or names.** At most ~3 iterations, because "good enough" beats perfect.
If a call takes over 20 s: first shrink the image (the client already sends ≤1280 px), then check whether the model supports `reasoning: { effort: "low" }` in the SDK types and add it in `openai.ts`, or point `OPENAI_VISION_MODEL` at a faster model via env.

**3. Tune the plan prompt (T+40–50)**
Check that urgent items appear on day 1–2, that there are ≤2 missing ingredients per dish, real recipes, and `label` = Tonight / Tomorrow / weekday. Adjust `PLAN_PROMPT` wording only.

**4. Save the Demo-mode data (by T+55)**
Once the outputs for the *real* `web/public/demo/fridge.jpg` look good:
`cp /tmp/fridgetwin-analyze.json public/demo/analyze.json && cp /tmp/fridgetwin-plan.json public/demo/plan.json` → commit.
This is the stage fallback, and it must match the real photo so the dots line up.

**5. Verify the push end-to-end (by T+60)**
`scripts/smoke.sh` sends one push now and one 2 minutes later. Confirm both arrive on the presenter's phone. If the scheduled one doesn't arrive, report it to your human (the demo push alone is acceptable).

**6. Harden (T+60–80)**
- Every route returns `{ error: string }` with a 4xx/5xx status on failure (already the pattern; keep it).
- `/api/analyze`: if the model returns 0 items, return 200 with `items: []` and `notes` explaining why (the UI handles an empty list).
- No API keys or topic names in logs or responses.

## Do not
Touch frontend or 3D files, add packages, add new routes, change any request/response shape, or commit `.env.local`.

## Acceptance check (then report to your human)
`bash scripts/smoke.sh` prints a sensible item list, a 3-day plan, and the phone receives the push. `public/demo/analyze.json` and `plan.json` are real outputs for `public/demo/fridge.jpg`. Build + lint pass.
