import type { Item, PlanResponse } from "@/lib/types";

const encoder = new TextEncoder();

function text(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[;,]/g, "\\$&")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

function fold(line: string): string {
  let value = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      value += "\r\n ";
      bytes = 1;
    }
    value += character;
    bytes += size;
  }
  return value;
}

function utc(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function eventId(value: string): string {
  let hash = 2166136261;
  for (const character of value) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function mealCalendar(plan: PlanResponse, items: Item[], now = new Date()): string {
  const names = new Map(items.map((item) => [item.id, item.name]));
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FridgeTwin//Dinner Plan//EN", "CALSCALE:GREGORIAN"];
  for (const day of plan.days) {
    const start = new Date(now);
    start.setDate(start.getDate() + day.day_index - 1);
    start.setHours(17, 0, 0, 0);
    const end = new Date(start.getTime() + Math.max(1, day.minutes) * 60_000);
    const onHand = day.uses_item_ids.flatMap((id) => {
      const name = names.get(id);
      return name ? [name] : [];
    });
    const description = [
      day.why,
      onHand.length ? "From your fridge: " + onHand.join(", ") : "",
      day.missing_ingredients.length ? "To buy: " + day.missing_ingredients.join(", ") : "",
      ...day.steps.map((step, index) => (index + 1) + ". " + step),
    ].filter(Boolean).join("\n");
    const startTime = utc(start);
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + startTime + "-" + eventId(day.dish + "\n" + description) + "@fridgetwin.app",
      "DTSTAMP:" + utc(now),
      "DTSTART:" + startTime,
      "DTEND:" + utc(end),
      "SUMMARY:" + text(day.dish),
      "DESCRIPTION:" + text(description),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
