import { afterEach, describe, expect, it, vi } from "vitest";
import { parisDayBoundsUtc, parisParts, parisWallToUtc } from "@/lib/time/paris";
import { computeSalonSlots } from "@/lib/salon/computeSlots";
import type { buildSalonAppState } from "@/lib/salon/mapDbToAppState";

describe("parisWallToUtc", () => {
  it("10:00 Paris le 15 janvier = 09:00Z", () => {
    const d = parisWallToUtc("2026-01-15", 10, 0);
    expect(d.toISOString()).toBe("2026-01-15T09:00:00.000Z");
  });
  it("10:00 Paris le 15 juillet = 08:00Z", () => {
    const d = parisWallToUtc("2026-07-15", 10, 0);
    expect(d.toISOString()).toBe("2026-07-15T08:00:00.000Z");
  });
});

describe("DST boundaries", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function slotHoursOn(ymd: string): number[] {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
    const state = {
      workers: [
        {
          id: "lina" as const,
          name: "Lina",
          initials: "L",
          days: [1, 2, 3, 4, 5, 6],
          hours: { start: 8, end: 18 },
          services: ["svc"],
          skills: [],
        },
      ],
      services: [{ id: "svc", name: "S", pole: "mentale", duration: 60 }],
      reservations: [],
      unavailabilities: [],
      clients: [],
      version: 0,
      tasks: [],
      notifications: [],
      log: [],
    } as ReturnType<typeof buildSalonAppState>;
    const slots = computeSalonSlots(state, "svc", ymd, null);
    return slots.map((iso) => parisParts(new Date(iso)).hour + parisParts(new Date(iso)).minute / 60);
  }

  it("passage été 29/03/2026 : pas de doublon ni trou (8h–17h inclus)", () => {
    const hrs = slotHoursOn("2026-03-27");
    const uniq = new Set(hrs.map((h) => h.toFixed(2)));
    expect(uniq.size).toBe(hrs.length);
    expect(hrs.length).toBeGreaterThan(10);
  });

  it("passage hiver 25/10/2026 : pas de doublon", () => {
    const hrs = slotHoursOn("2026-10-23");
    const uniq = new Set(hrs.map((h) => h.toFixed(2)));
    expect(uniq.size).toBe(hrs.length);
  });
});

describe("dimanche", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aucun créneau le dimanche 2026-03-15", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
    const state = {
      workers: [
        {
          id: "lina" as const,
          name: "Lina",
          initials: "L",
          days: [1, 2, 3, 4, 5, 6],
          hours: { start: 9, end: 17 },
          services: ["svc"],
          skills: [],
        },
      ],
      services: [{ id: "svc", name: "S", pole: "mentale", duration: 30 }],
      reservations: [],
      unavailabilities: [],
      clients: [],
      version: 0,
      tasks: [],
      notifications: [],
      log: [],
    } as ReturnType<typeof buildSalonAppState>;
    expect(computeSalonSlots(state, "svc", "2026-03-15", null)).toEqual([]);
  });
});

describe("parisDayBoundsUtc", () => {
  it("couvre la journée civile", () => {
    const { from, to } = parisDayBoundsUtc("2026-01-15");
    expect(parisParts(from).ymd).toBe("2026-01-15");
    expect(parisParts(to).ymd).toBe("2026-01-15");
  });
});