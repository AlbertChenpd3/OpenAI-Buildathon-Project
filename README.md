# FridgeTwin (OpenAI Buildathon, 12/5/2026)

**Snap your fridge → see a 3D twin with expiry tags → get a 3-day "eat-this-first" dinner plan → your phone reminds you.**

Built for UN **SDG 12.3** (halve per-capita food waste at the retail and consumer level by 2030). Households waste about 79 kg of food per person per year (UNEP Food Waste Index 2024).

## Start here (everyone)

```bash
git pull
cd web && npm install && cp .env.example .env.local   # Backend fills in the key + ntfy topic
npm run dev                                            # → http://localhost:3000/?demo=1 → "Use demo photo"
```

Then open your AI tool **at the repo root** and paste your role prompt:

| Role | Prompt |
|---|---|
| Frontend | [prompts/01_FRONTEND.md](prompts/01_FRONTEND.md) |
| Backend | [prompts/02_BACKEND.md](prompts/02_BACKEND.md) |
| 3D / Modeling | [prompts/03_3D.md](prompts/03_3D.md) |

[AGENTS.md](AGENTS.md) is the **master prompt** (shared rules; auto-loaded by Codex/Cursor, and by Claude Code via [CLAUDE.md](CLAUDE.md)). [PLAN.md](PLAN.md) has the timeline and demo script; [CONTRACTS.md](CONTRACTS.md) has the data contracts.

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind 4) in `web/` · OpenAI Responses API (vision + Structured Outputs) · Spark (Three.js Gaussian-splat renderer) + a Scaniverse scan · ntfy.sh phone reminders · localStorage, no database.
