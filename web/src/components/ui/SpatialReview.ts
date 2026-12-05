"use client";

import { createContext } from "react";
import type { Zone } from "@/lib/types";

const LABELS: Record<Zone, string> = {
  freezer: "Freezer",
  top_left: "Top shelf · left",
  top_right: "Top shelf · right",
  middle_left: "Middle shelf · left",
  middle_right: "Middle shelf · right",
  bottom_left: "Bottom shelf · left",
  bottom_right: "Bottom shelf · right",
  crisper: "Crisper drawer",
  door_upper: "Upper door shelf",
  door_lower: "Lower door shelf",
};

export function shelfLabel(zone: Zone): string {
  return LABELS[zone];
}

export const SpatialReviewContext = createContext<((itemId: string) => void) | null>(null);
