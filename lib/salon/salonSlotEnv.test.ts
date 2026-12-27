import { describe, expect, it } from "vitest";
import { parisWallToUtc } from "@/lib/time/paris";
import { slotOverlapsClosure, slotWithinOpeningHours } from "@/lib/salon/salonSlotEnv";

const hours = [
  { dow: 0, open_time: null, close_time: null, closed: true },
  { dow: 1, open_time: "09:00:00", close_time: "19:00:00", closed: false },
];

describe("salonSlotEnv", () => {
  it("refuse un créneau hors ouverture", () => {
    const start = parisWallToUtc("2026-04-06", 8, 0);
    const end = parisWallToUtc("2026-04-06", 9, 0);
    expect(slotWithinOpeningHours(start, end, hours)).toBe(false);
  });

  it("accepte un créneau dans les horaires", () => {
    const start = parisWallToUtc("2026-04-06", 10, 0);
    const end = parisWallToUtc("2026-04-06", 11, 0);
    expect(slotWithinOpeningHours(start, end, hours)).toBe(true);
  });

  it("détecte le chevauchement avec une fermeture", () => {
    const start = parisWallToUtc("2026-04-06", 10, 0);
    const end = parisWallToUtc("2026-04-06", 11, 0);
    const closures = [
      {
        start_at: parisWallToUtc("2026-04-06", 9, 0).toISOString(),
        end_at: parisWallToUtc("2026-04-06", 12, 0).toISOString(),
      },
    ];
    expect(slotOverlapsClosure(start, end, closures)).toBe(true);
  });
});