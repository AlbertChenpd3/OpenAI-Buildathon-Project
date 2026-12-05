"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import demoInventory from "../../public/demo/analyze.json";
import demoPlan from "../../public/demo/plan.json";
import {
  analyzeFridge, buildReminders, DEMO_PHOTO_URL, isDemoMode,
  planMeals, resizeImage, scheduleReminders, setDemoMode, urlToDataUrl,
} from "@/lib/api";
import { mealCalendar } from "@/components/ui/calendar";
import { STATUS_COLORS, summarize, withDerived } from "@/lib/rules";
import { hasUnknownManualDate, MANUAL_UNKNOWN_DATE, useFridgeStore, validItems, validPlan } from "@/lib/store";
import { ZONES, type Item, type PlanResponse, type Status, type Zone } from "@/lib/types";
import { shelfLabel, SpatialReviewContext } from "@/components/ui/SpatialReview";
import { EmptyState, SceneBoundary, SceneFallback, StatusDot, StatusPill, STATUS_LABEL } from "@/components/ui/FridgeUI";

const FridgeScene = dynamic(() => import("@/components/three/FridgeScene"), {
  ssr: false,
  loading: () => <p role="status" className="scene-loading">Opening fridge view…</p>,
});

const TABS = ["Fridge", "3D", "Plan", "Impact"] as const;
type Tab = typeof TABS[number];
type Task = "scan" | "plan" | "notify";
type Notice = { kind: "info" | "error"; text: string; demoRetry?: boolean };
const TAB_ICON = { Fridge: "▤", "3D": "◇", Plan: "≡", Impact: "↗" };
const PROGRESS: Record<Task, string[]> = {
  scan: ["Reading labels…", "Looking for visible food…", "Estimating what to use first…"],
  plan: ["Reviewing your inventory…", "Finding meals for the next three days…", "Putting the shopping list together…"],
  notify: ["Scheduling reminders…"],
};
const SOURCE_LABEL = {
  printed_date: "▣ Printed date",
  typical_shelf_life: "◷ Typical shelf life",
  visual_freshness: "◉ Visual estimate",
};
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

function setMode(on: boolean) {
  const url = new URL(window.location.href);
  url.searchParams.set("demo", on ? "1" : "0");
  window.history.replaceState(window.history.state, "", url);
  setDemoMode(on);
}

function DayCount({ item }: { item: Item }) {
  return <span className="day-count">{hasUnknownManualDate(item) ? "Date unknown" : item.days_left === 0 ? "Today!" :
    item.days_left === 1 ? "1 day left" : item.days_left + " days left"}</span>;
}

function InventoryPhoto({ source, items, selected, onSelect }: {
  source: string;
  items: Item[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="photo-unavailable">Photo unavailable. You can still review the inventory.</div>;
  return <div className="photo-frame">
    {/* User uploads are data URLs. Preserve their intrinsic aspect ratio for label coordinates. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={source} alt="Fridge shelf photo" width={1000} height={720} onError={() => setFailed(true)} />
    <div className="photo-points" aria-label="Detected food locations">
      {items.filter((item) => !item.id.startsWith("manual-")).map((item) => <button key={item.id} type="button" className="photo-point"
        aria-label={"Find " + item.name} aria-pressed={selected === item.id}
        style={{ left: item.center.x * 100 + "%", top: item.center.y * 100 + "%" }}
        onClick={() => onSelect(item.id)}>
        <span style={{ backgroundColor: STATUS_COLORS[item.status] }} />
      </button>)}
    </div>
  </div>;
}

function MealCards({ plan, items }: { plan: PlanResponse; items: Item[] }) {
  const lookup = new Map(items.map((item) => [item.id, item]));
  return <div className="meal-grid">{plan.days.map((day) => {
    const uses = day.uses_item_ids.flatMap((id) => {
      const item = lookup.get(id);
      return item ? [item] : [];
    });
    return <article className="panel meal-card" key={day.day_index}>
      <div className="meal-top"><span>{day.label}</span><span>{day.minutes} min</span></div>
      <h3>{day.dish}</h3>
      {uses.length > 0 && <ul className="ingredient-list" aria-label="Uses from your fridge">
        {uses.map((item) => <li key={item.id}><StatusDot status={item.status} />
          <span>{item.name}<small className="muted"> · {shelfLabel(item.zone)}</small></span>
        </li>)}
      </ul>}
      {day.missing_ingredients.length > 0 && <p><strong>Need:</strong> {day.missing_ingredients.join(", ")}</p>}
      <p className="meal-why">{day.why}</p>
      <details><summary>Cooking steps</summary><ol>{day.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></details>
      <span className="saved-pill">{number.format(day.co2e_rescued_kg)} kg CO₂e potentially rescued</span>
    </article>;
  })}</div>;
}

export default function Home() {
  const { state, setState, ready, storageWarning } = useFridgeStore();
  const { items, photoUrl, plan, rescued, analyzedAt, scanNotes } = state;
  const [tab, setTab] = useState<Tab>("Fridge");
  const [mode, setModeState] = useState<boolean | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [phase, setPhase] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [preferences, setPreferences] = useState("");
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const [sent, setSent] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const [undoItem, setUndoItem] = useState<Item | null>(null);
  const [sceneVersion, setSceneVersion] = useState(0);
  const [shelfReview, setShelfReview] = useState<{ itemId: string; zone: Zone } | null>(null);
  const reviewPanel = useRef<HTMLElement>(null);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const switched = useRef(false);
  const itemRows = useRef(new Map<string, HTMLLIElement>());

  const demo = mode === true;
  const sampleInventory = photoUrl === DEMO_PHOTO_URL;
  const disabled = !ready || mode === null || task !== null;
  const estimatedItems = items.filter((item) => !hasUnknownManualDate(item));
  const summary = summarize(estimatedItems);
  const later = estimatedItems.length - summary.urgent_count - summary.soon_count;
  const statuses: { key: Status; count: number }[] = [
    { key: "urgent", count: summary.urgent_count },
    { key: "soon", count: summary.soon_count },
    { key: "ok", count: later },
  ];
  const sorted = [...items].sort((a, b) => a.days_left - b.days_left || a.name.localeCompare(b.name));
  const scanDate = analyzedAt ? dateFormat.format(new Date(analyzedAt)) : null;

  useEffect(() => {
    const sync = () => setModeState(isDemoMode());
    queueMicrotask(sync);
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  useEffect(() => {
    if (!task || PROGRESS[task].length < 2) return;
    const interval = window.setInterval(() => setPhase((now) => (now + 1) % PROGRESS[task].length), 1500);
    return () => window.clearInterval(interval);
  }, [task]);

  useEffect(() => {
    if (switched.current) heading.current?.focus({ preventScroll: true });
  }, [tab]);

  function go(next: Tab) {
    if (next === tab) return;
    switched.current = true;
    setTab(next);
  }

  function applyMode(on: boolean) {
    setMode(on);
    setModeState(on);
    setNotice(null);
  }

  async function run(kind: Task, work: () => Promise<void>) {
    if (lock.current || !ready) return;
    lock.current = true;
    setTask(kind);
    setPhase(0);
    setNotice(null);
    try {
      await work();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : "Please try again.";
      const retry = kind === "scan" ? "Could not analyze this photo." :
        kind === "plan" ? "Could not create a meal plan." : "Could not schedule reminders.";
      setNotice({ kind: "error", text: retry + " " + detail, demoRetry: !isDemoMode() && kind !== "notify" });
    } finally {
      lock.current = false;
      setTask(null);
    }
  }

  function resetPlanControls() {
    setChecked(new Set());
    setSent(false);
    setAttempted(false);
  }

  function scan(file?: File) {
    void run("scan", async () => {
      if (file && (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES)) {
        throw new Error("Choose an image up to 15 MB.");
      }
      // The upload action always performs live recognition. The sample button is the only scan action that uses fixtures.
      const usingDemo = !file;
      applyMode(usingDemo);
      const source = file ? await resizeImage(file) :
        await urlToDataUrl(DEMO_PHOTO_URL).catch((error: unknown) => {
          if (!usingDemo) throw error;
          return DEMO_PHOTO_URL;
        });
      const response = await analyzeFridge(source).catch((error: unknown) => {
        if (!usingDemo) throw error;
        return demoInventory;
      });
      const detected: unknown = response.items;
      if (!validItems(detected)) throw new Error("The response did not contain a usable inventory.");
      setState((before) => ({
        ...before,
        photoUrl: usingDemo ? DEMO_PHOTO_URL : source,
        items: detected,
        plan: null,
        analyzedAt: new Date().toISOString(),
        scanNotes: typeof response.notes === "string" ? response.notes.trim().slice(0, 1600) : "",
      }));
      resetPlanControls();
      setUndoItem(null);
      setFocused(null);
      setShelfReview(null);
      setSceneVersion((version) => version + 1);
      go("Fridge");
      if (!detected.length) setNotice({ kind: "info", text: "No food was detected. Try a brighter photo with the fridge open." });
    });
  }

  function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) scan(file);
  }

  function addManualFood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || lock.current) return;
    const entry = new FormData(event.currentTarget);
    const name = String(entry.get("food") ?? "").trim();
    const shelf = ZONES.find((zone) => zone === entry.get("zone"));
    if (!name || !shelf) return;
    const dayText = String(entry.get("days") ?? "").trim();
    const days = Number(dayText);
    if (!Number.isInteger(days) || days < 0 || days > 365) return;
    const food = withDerived({
      id: "manual-" + crypto.randomUUID(), name, zone: shelf,
      quantity: String(entry.get("quantity") ?? "").trim() || "Amount unknown",
      category: "condiments_other" as const, est_weight_g: 0,
      center: { x: 0.5, y: 0.5 }, days_left: days,
      date_source: "typical_shelf_life" as const,
      evidence: dayText ? "User-entered use-first estimate" : MANUAL_UNKNOWN_DATE,
      confidence: "low" as const,
    });
    setState((before) => ({ ...before, items: [...before.items, food], plan: null }));
    resetPlanControls();
    event.currentTarget.reset();
    setNotice({ kind: "info", text: name + " added to inventory." });
  }

  function updateDays(item: Item, offset: number) {
    if (disabled || lock.current) return;
    setState((before) => ({
      ...before,
      items: before.items.map((candidate) => candidate.id === item.id
        ? withDerived({ ...candidate, days_left: Math.max(0, candidate.days_left + offset),
          evidence: candidate.id.startsWith("manual-") ? "User-entered use-first estimate" : candidate.evidence })
        : candidate),
      plan: null,
    }));
    resetPlanControls();
  }

  function eat(item: Item) {
    if (disabled || lock.current) return;
    setState((before) => {
      if (!before.items.some((candidate) => candidate.id === item.id)) return before;
      return {
        ...before,
        items: before.items.filter((candidate) => candidate.id !== item.id),
        plan: null,
        rescued: { kg: before.rescued.kg + item.est_weight_g / 1000, co2e_kg: before.rescued.co2e_kg + item.co2e_kg },
      };
    });
    resetPlanControls();
    setUndoItem(item);
    setNotice(null);
  }

  function undoEaten() {
    if (!undoItem || disabled || lock.current) return;
    setState((before) => {
      if (before.items.some((item) => item.id === undoItem.id)) return before;
      return {
        ...before,
        items: [...before.items, undoItem],
        plan: null,
        rescued: {
          kg: Math.max(0, before.rescued.kg - undoItem.est_weight_g / 1000),
          co2e_kg: Math.max(0, before.rescued.co2e_kg - undoItem.co2e_kg),
        },
      };
    });
    resetPlanControls();
    setUndoItem(null);
  }

  function makePlan() {
    const usable = estimatedItems.filter((item) => item.days_left > 0);
    if (!usable.length) {
      setNotice({ kind: "error", text: "Add a use-first estimate for at least one item before planning meals." });
      return;
    }
    void run("plan", async () => {
      // Keep the food and plan on the same source, even if the Demo switch changed after scanning.
      const usingDemo = sampleInventory;
      applyMode(usingDemo);
      const next = await planMeals(usable, preferences.trim()).catch((error: unknown) => {
        if (!usingDemo) throw error;
        return demoPlan;
      });
      if (!validPlan(next)) throw new Error("The response did not contain usable dinner cards.");
      setState((before) => ({ ...before, plan: next }));
      resetPlanControls();
    });
  }

  function sendReminders() {
    if (!plan || sent || attempted) return;
    void run("notify", async () => {
      setAttempted(true);
      const result = await scheduleReminders(buildReminders(plan, items));
      if (!Number.isFinite(result.scheduled) || !Number.isFinite(result.failed)) {
        throw new Error("The response could not confirm delivery.");
      }
      setSent(result.scheduled > 0);
      setNotice({
        kind: result.failed ? "error" : "info",
        text: result.failed
          ? result.scheduled + " scheduled · " + result.failed + " failed."
          : "Reminders scheduled: " + result.scheduled + " — check your phone.",
      });
    });
  }

  const reviewShelf = useCallback((id: string, reveal = true) => {
    const item = items.find((candidate) => candidate.id === id);
    setShelfReview(item ? { itemId: item.id, zone: item.zone } : null);
    if (item && reveal) reviewPanel.current?.scrollIntoView({ block: "nearest" });
  }, [items]);

  function confirmShelf() {
    if (!shelfReview || disabled) return;
    const item = items.find((candidate) => candidate.id === shelfReview.itemId);
    if (!item) return;
    const zone = shelfReview.zone;
    setState((before) => ({ ...before, items: before.items.map((food) =>
      food.id === item.id ? { ...food, zone } : food) }));
    setNotice({ kind: "info", text: item.name + " saved to " + shelfLabel(zone) + ". Fridge and Plan show the updated shelf." });
  }

  function downloadCalendar() {
    if (!plan) return;
    const calendar = mealCalendar(plan, items);
    const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "fridgetwin-dinner-plan.ics";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setNotice({ kind: "info", text: "Calendar export ready. Import the .ics file into your calendar." });
  }

  function selectItem(id: string) {
    setFocused(id);
    const row = itemRows.current.get(id);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="app-header">
      <div className="header-inner">
        <div className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /></span>
          <div><strong>FridgeTwin</strong><span>Eat what expires first</span></div>
        </div>
        <nav className="tabs" aria-label="Main navigation">
          {TABS.map((name) => <button key={name} type="button" aria-current={name === tab ? "page" : undefined}
            onClick={() => go(name)}><span aria-hidden="true">{TAB_ICON[name]}</span>{name}</button>)}
        </nav>
        <label className="demo-toggle"><span>Demo</span>
          <input type="checkbox" checked={demo} disabled={disabled} onChange={(event) => applyMode(event.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
        </label>
      </div>
    </header>
    <main className="main-content" id="main-content">
      <div className="page-head">
        <div><h1 ref={heading} tabIndex={-1}>{tab === "Fridge" ? "Your fridge" : tab === "3D" ? "Fridge twin" : tab === "Plan" ? "Dinner plan" : "Your impact"}</h1>
          {tab === "Fridge" && <p>See what you have and what to use first.</p>}
          {tab === "3D" && <p>Find food on the shelf where it was spotted.</p>}
          {tab === "Plan" && <p>Three dinners built around the food already in your fridge.</p>}
          {tab === "Impact" && <p>Track what you used and what could go to waste.</p>}
        </div>
        {scanDate && tab === "Fridge" && <span className="scan-date">Last scanned {scanDate}</span>}
      </div>

      {storageWarning && <p className="notice" role="status">{storageWarning}</p>}
      {notice && <div className={"notice " + (notice.kind === "error" ? "notice-error" : "")}
        role={notice.kind === "error" ? "alert" : "status"}>
        <span>{notice.text}</span>
        {notice.demoRetry && <button type="button" className="button secondary" disabled={disabled}
          onClick={() => scan()}>Use demo photo instead</button>}
      </div>}
      {undoItem && <div className="notice" role="status"><span>{undoItem.name} marked as eaten.</span>
        <button type="button" className="button text-button" disabled={disabled} onClick={undoEaten}>Undo</button>
      </div>}
      <div aria-live="polite" className={task ? "progress" : "sr-only"}>
        {task && <><span className="spinner" aria-hidden="true" />{PROGRESS[task][phase] ?? PROGRESS[task][0]}</>}
      </div>

      {tab === "Fridge" && <div className="fridge-grid">
        <section className="panel photo-panel" aria-labelledby="photo-heading">
          <div className="section-top"><h2 id="photo-heading">Fridge photo</h2>{sampleInventory && <span className="sample-label">Sample inventory</span>}</div>
          {photoUrl
            ? <InventoryPhoto key={photoUrl} source={photoUrl} items={items} selected={focused} onSelect={selectItem} />
            : <div className="photo-empty"><span className="large-fridge" aria-hidden="true">▤</span>
              <p>{ready ? "Add a photo to see what’s on your shelves." : "Loading your inventory…"}</p></div>}
          <div className="actions">
            <label className={"button primary upload" + (disabled ? " unavailable" : "")}>
              Snap fridge<input type="file" accept="image/*" capture="environment" disabled={disabled} onChange={onPhoto} />
            </label>
            <button type="button" className="button secondary" disabled={disabled} onClick={() => scan()}>Use demo photo</button>
          </div>
          <p className="muted small">Snap fridge analyzes your photo. Use demo photo loads a sample inventory.</p>
        </section>
        <section className="panel inventory-panel" aria-labelledby="inventory-heading">
          <div className="section-top"><h2 id="inventory-heading">Inventory</h2><span className="muted">{items.length} items</span></div>
          {scanNotes && <div className="mb-3 rounded-lg bg-emerald-50 p-3">
            <h3>Check these visible packages</h3><p className="muted small whitespace-pre-line break-words">{scanNotes}</p>
          </div>}
          <details className="mb-3 rounded-lg border border-emerald-100 p-3">
            <summary className="font-semibold">Add food manually</summary>
            <form className="mt-3 grid gap-2" onSubmit={addManualFood}>
              <label className="grid gap-1 text-sm">Food name<input name="food" required maxLength={80} className="button secondary text-left" disabled={disabled} /></label>
              <label className="grid gap-1 text-sm">Quantity <input name="quantity" maxLength={60} placeholder="e.g. 1 container" className="button secondary text-left" disabled={disabled} /></label>
              <label className="grid gap-1 text-sm">Shelf<select name="zone" required defaultValue="" className="button secondary" disabled={disabled}>
                <option value="">Choose a shelf</option>{ZONES.map((zone) => <option key={zone} value={zone}>{shelfLabel(zone)}</option>)}
              </select></label>
              <label className="grid gap-1 text-sm">Use-first estimate in days (optional)<input name="days" type="number" min={0} max={365} step={1} className="button secondary text-left" disabled={disabled} /></label>
              <button className="button primary justify-self-start" disabled={disabled}>Save food</button>
            </form>
          </details>
          <div className="status-overview">{statuses.map(({ key, count }) =>
            <span key={key}><StatusDot status={key} />{count} {STATUS_LABEL[key].toLowerCase()}</span>)}</div>
          {task === "scan" ? <div className="skeleton-list" aria-hidden="true"><i /><i /><i /></div>
            : !items.length ? <p className="inventory-empty">{photoUrl ? "No items to review." : "Scan a photo to start your inventory."}</p>
            : <ul className="inventory-list">{sorted.map((item) =>
              <li key={item.id} tabIndex={-1} className={focused === item.id ? "food-row highlighted" : "food-row"}
                ref={(row) => { if (row) itemRows.current.set(item.id, row); else itemRows.current.delete(item.id); }}>
                <div className="food-top"><div><h3>{item.name}</h3><p>{item.quantity}</p></div>{hasUnknownManualDate(item) ? <span className="status-pill">Needs review</span> : <StatusPill status={item.status} />}</div>
                <p className="evidence">{item.id.startsWith("manual-") ? "Added manually" : SOURCE_LABEL[item.date_source]}{item.evidence && " · " + item.evidence}</p>
                <p className="evidence"><strong>Shelf:</strong> {shelfLabel(item.zone)}</p>
                <div className="food-actions"><div className="stepper">
                  <button type="button" aria-label={"Decrease days left for " + item.name}
                    disabled={disabled || item.days_left === 0} onClick={() => updateDays(item, -1)}>−</button>
                  <DayCount item={item} />
                  <button type="button" aria-label={"Increase days left for " + item.name}
                    disabled={disabled || item.days_left >= 365} onClick={() => updateDays(item, 1)}>+</button>
                </div>
                <button type="button" className="button eaten" disabled={disabled} onClick={() => eat(item)}>Eaten ✓</button></div>
              </li>)}</ul>}
          <p className="footnote">Estimated freshness — always check before eating.</p>
        </section>
      </div>}

      {tab === "3D" && (!items.length
        ? <EmptyState title="No food to place yet" action={<button className="button primary" onClick={() => go("Fridge")}>Go to Fridge</button>}>
          Scan a fridge photo to see where the food sits.
        </EmptyState>
        : <section className="panel view-panel">
          <div className="scene-container">
            <SceneBoundary key={sceneVersion} fallback={<SceneFallback items={items} />}>
              <SpatialReviewContext.Provider value={reviewShelf}>
                <FridgeScene items={items} photoUrl={photoUrl} />
              </SpatialReviewContext.Provider>
            </SceneBoundary>
          </div>
          {sampleInventory && <p className="muted small">Sample food labels are shown for this demo.</p>}
          <div className="legend"><span>Drag to look around</span>{statuses.map(({ key }) => <StatusPill key={key} status={key} />)}</div>
          <p className="footnote">Estimated freshness — always check before eating.</p>
          <section className="mt-4 grid gap-2 border-t border-gray-200 pt-4" ref={reviewPanel} aria-labelledby="review-shelf-heading">
            <h2 id="review-shelf-heading">Confirm shelf location</h2>
            <p className="muted small">Select a label in the scene or pick a food below. Check its shelf and save the location to your inventory.</p>
            <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); confirmShelf(); }}>
              <label className="grid gap-1 text-sm font-semibold">Food
                <select className="button secondary" value={shelfReview?.itemId ?? ""} disabled={disabled}
                  onChange={(event) => reviewShelf(event.target.value, false)}>
                  <option value="">Choose food</option>
                  {sorted.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-semibold">Shelf
                <select className="button secondary" value={shelfReview?.zone ?? ""} disabled={disabled || !shelfReview}
                  onChange={(event) => { const zone = ZONES.find((value) => value === event.target.value); if (zone) setShelfReview((before) => before ? { ...before, zone } : null); }}>
                  <option value="">Choose shelf</option>
                  {ZONES.map((zone) => <option value={zone} key={zone}>{shelfLabel(zone)}</option>)}
                </select>
              </label>
              <button className="button primary" disabled={disabled || !shelfReview}>Save shelf location</button>
            </form>
          </section>
        </section>)}

      {tab === "Plan" && (!items.length
        ? <EmptyState title="Start with your fridge" action={<button className="button primary" onClick={() => go("Fridge")}>Go to Fridge</button>}>
          Add a photo and review your inventory to create a dinner plan.
        </EmptyState>
        : <>
          <form className="panel plan-form" onSubmit={(event) => { event.preventDefault(); makePlan(); }}>
            <label htmlFor="preferences">Food preferences<input id="preferences" value={preferences}
              maxLength={240} disabled={disabled} onChange={(event) => setPreferences(event.target.value)}
              placeholder="e.g. vegetarian, no nuts" /></label>
            <button className="button primary" disabled={disabled}>Plan my next 3 days</button>
          </form>
          {sampleInventory && <p className="muted">This sample inventory uses a saved example plan.</p>}
          {task === "plan" && <div className="skeleton-list" aria-hidden="true"><i /><i /><i /></div>}
          {plan && <>
            <MealCards plan={plan} items={items} />
            <div className="plan-bottom">
              <section className="panel shopping"><h2>Shopping list</h2>
                {plan.shopping_list.length ? plan.shopping_list.map((food, index) =>
                  <label key={index}><input type="checkbox" checked={checked.has(index)} onChange={(event) => {
                    const on = event.target.checked;
                    setChecked((before) => { const next = new Set(before); if (on) next.add(index); else next.delete(index); return next; });
                  }} />{food}</label>) : <p>No additional ingredients listed.</p>}
              </section>
              <section className="panel plan-total"><h2>Make the most of this plan</h2>
                <p><strong>{number.format(plan.total_co2e_rescued_kg)} kg CO₂e</strong> potentially rescued</p>
                <p>{plan.tip}</p>
                <div className="actions">
                  <button className="button primary" disabled={disabled || sent || attempted} type="button" onClick={sendReminders}>
                    {sent ? "Reminders scheduled" : "Schedule reminders"}
                  </button>
                  <button className="button secondary" disabled={disabled} type="button" onClick={downloadCalendar}>
                    Download calendar (.ics)
                  </button>
                </div>
                <p className="small muted">Calendar export adds one event per dinner at 5:00 PM local time, starting today.</p>
                {attempted && !sent && <button className="button text-button" type="button" disabled={disabled}
                  onClick={() => { setAttempted(false); setNotice({ kind: "info", text: "Check your phone before retrying. A previous attempt may have sent some reminders." }); }}>
                  Enable retry
                </button>}
                {sampleInventory && <p className="small muted">Phone reminders use the live notification service.</p>}
              </section>
            </div>
          </>}
        </>)}

      {tab === "Impact" && <>
        <div className="metric-grid">
          {[
            [items.length, "Items tracked", ""],
            [summary.kg_at_risk, "Food at risk", "kg"],
            [summary.co2e_at_risk_kg, "Estimated CO₂e at risk", "kg"],
            [rescued.kg, "Food rescued so far", "kg"],
          ].map(([amount, label, unit]) => <article className="panel metric" key={label}>
            <h2>{label}</h2><p>{number.format(Number(amount))}{unit && <span> {unit}</span>}</p>
          </article>)}
        </div>
        <section className="panel impact-distribution"><h2>What needs attention</h2>
          {items.length > 0 && <div className="distribution" aria-hidden="true">
            {statuses.map(({ key, count }) => <span key={key} style={{ flexGrow: count, backgroundColor: STATUS_COLORS[key] }} />)}
          </div>}
          <div className="status-overview">{statuses.map(({ key, count }) =>
            <span key={key}><StatusDot status={key} />{count} {STATUS_LABEL[key].toLowerCase()}</span>)}</div>
          <p className="footnote">Estimated freshness — always check before eating.</p>
        </section>
        <aside className="sdg-note">
          <h2>SDG 12.3</h2>
          <p>Halve per-capita food waste at retail and consumer level by 2030.</p>
          <p className="small">The average person wastes about 79 kg of food at home each year (UNEP Food Waste Index 2024).</p>
        </aside>
      </>}
    </main>
  </div>;
}
