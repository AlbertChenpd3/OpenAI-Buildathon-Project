"use client";
// Owner: 3D. STUB: a flat "zone map" so the app works end-to-end from minute one.
// The 3D owner replaces the internals with the Spark Gaussian-splat scene (see prompts/03_3D.md),
// but MUST keep: the file path, `export default`, and the FridgeSceneProps signature.
import type { FridgeSceneProps, Item, Zone } from "@/lib/types";
import { STATUS_COLORS } from "@/lib/rules";

const GRID: { zone: Zone; area: string }[] = [
  { zone: "freezer", area: "1 / 1 / 2 / 3" },
  { zone: "top_left", area: "2 / 1 / 3 / 2" },
  { zone: "top_right", area: "2 / 2 / 3 / 3" },
  { zone: "middle_left", area: "3 / 1 / 4 / 2" },
  { zone: "middle_right", area: "3 / 2 / 4 / 3" },
  { zone: "bottom_left", area: "4 / 1 / 5 / 2" },
  { zone: "bottom_right", area: "4 / 2 / 5 / 3" },
  { zone: "crisper", area: "5 / 1 / 6 / 3" },
  { zone: "door_upper", area: "1 / 3 / 4 / 4" },
  { zone: "door_lower", area: "4 / 3 / 6 / 4" },
];

export default function FridgeScene({ items }: FridgeSceneProps) {
  const byZone = (z: Zone): Item[] => items.filter((i) => i.zone === z);
  return (
    <div className="h-full w-full rounded-2xl bg-slate-100 p-3">
      <div className="grid h-full gap-2" style={{ gridTemplateColumns: "1fr 1fr 0.6fr", gridTemplateRows: "0.7fr 1fr 1fr 1fr 0.9fr" }}>
        {GRID.map(({ zone, area }) => (
          <div key={zone} style={{ gridArea: area }} className="flex flex-col gap-1 rounded-lg border border-slate-300 bg-white/70 p-1.5">
            <span className="text-[10px] uppercase tracking-wide text-slate-400">{zone.replace("_", " ")}</span>
            <div className="flex flex-wrap gap-1">
              {byZone(zone).map((it) => (
                <span key={it.id} className="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" style={{ background: STATUS_COLORS[it.status] }}>
                  {it.name} · {it.days_left}d
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
