#!/usr/bin/env bash
# Owner: Backend. Smoke-test all three API routes against a running dev server.
# Usage (from web/):  bash scripts/smoke.sh [photo.jpg] [base_url]
#   Defaults: public/demo/fridge.jpg and http://localhost:3000
# Writes the real results to /tmp/fridgetwin-analyze.json and /tmp/fridgetwin-plan.json.
# If they look good:  cp /tmp/fridgetwin-analyze.json public/demo/analyze.json
#                     cp /tmp/fridgetwin-plan.json    public/demo/plan.json
set -euo pipefail
PHOTO="${1:-public/demo/fridge.jpg}"
BASE="${2:-http://localhost:3000}"

python3 - "$PHOTO" <<'EOF'
import base64, datetime, json, sys
img = base64.b64encode(open(sys.argv[1], "rb").read()).decode()
json.dump({"image": "data:image/jpeg;base64," + img, "today": datetime.date.today().isoformat()},
          open("/tmp/fridgetwin-analyze-req.json", "w"))
EOF

echo "== /api/analyze ($PHOTO)"
time curl --fail-with-body -sS -X POST "$BASE/api/analyze" -H 'content-type: application/json' \
  -d @/tmp/fridgetwin-analyze-req.json -o /tmp/fridgetwin-analyze.json
python3 -c "
import json; a = json.load(open('/tmp/fridgetwin-analyze.json'))
if 'error' in a: raise SystemExit('ERROR: ' + a['error'])
print(a['summary']); print('notes:', a['notes'])
for i in a['items']: print(f\"  {i['days_left']:>3}d  {i['status']:<6} {i['zone']:<13} {i['name']}  ({i['evidence']})\")
"

echo "== /api/plan"
python3 -c "
import json; a = json.load(open('/tmp/fridgetwin-analyze.json'))
json.dump({'items': a['items'], 'days': 3, 'servings': 2, 'preferences': '', 'today': a['analyzed_at'][:10]}, open('/tmp/fridgetwin-plan-req.json', 'w'))
"
time curl --fail-with-body -sS -X POST "$BASE/api/plan" -H 'content-type: application/json' \
  -d @/tmp/fridgetwin-plan-req.json -o /tmp/fridgetwin-plan.json
python3 -c "
import json; p = json.load(open('/tmp/fridgetwin-plan.json'))
if 'error' in p: raise SystemExit('ERROR: ' + p['error'])
for d in p['days']: print(f\"  {d['label']}: {d['dish']}  uses={d['uses_item_ids']}  co2e={d['co2e_rescued_kg']}\")
print('shopping:', p['shopping_list'], ' total co2e:', p['total_co2e_rescued_kg'])
"

echo "== /api/notify (sends one push NOW and one in 2 minutes)"
IN2=$(( $(date +%s) + 120 ))
curl --fail-with-body -sS -X POST "$BASE/api/notify" -H 'content-type: application/json' \
  -d "{\"reminders\":[{\"title\":\"FridgeTwin smoke test\",\"message\":\"Push now\",\"at_unix\":0},{\"title\":\"FridgeTwin scheduled test\",\"message\":\"This one was scheduled 2 minutes ago\",\"at_unix\":$IN2}]}"
echo
