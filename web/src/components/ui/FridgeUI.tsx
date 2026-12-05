"use client";

import { Component, type ReactNode } from "react";
import { STATUS_COLORS } from "@/lib/rules";
import type { Item, Status } from "@/lib/types";

export const STATUS_LABEL: Record<Status, string> = {
  urgent: "Use first",
  soon: "Use soon",
  ok: "Later",
};

export function StatusDot({ status }: { status: Status }) {
  return <span className="status-dot" style={{ backgroundColor: STATUS_COLORS[status] }} aria-hidden="true" />;
}

export function StatusPill({ status }: { status: Status }) {
  return <span className="status-pill"><StatusDot status={status} />{STATUS_LABEL[status]}</span>;
}

export function EmptyState({ title, children, action }: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return <div className="empty-state panel"><h2>{title}</h2><p>{children}</p>{action}</div>;
}

export class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function SceneFallback({ items }: { items: Item[] }) {
  const shelves = new Map<string, Item[]>();
  for (const item of items) {
    const current = shelves.get(item.zone) ?? [];
    current.push(item);
    shelves.set(item.zone, current);
  }
  return <div className="scene-fallback">
    <p>3D view is unavailable. Items are grouped by shelf below.</p>
    <div className="shelf-grid">
      {Array.from(shelves, ([zone, foods]) => <section key={zone} className="shelf">
        <h3>{zone.replaceAll("_", " ")}</h3>
        <ul>{foods.map((item) => <li key={item.id}><StatusDot status={item.status} />{item.name}</li>)}</ul>
      </section>)}
    </div>
  </div>;
}
