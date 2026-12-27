import { describe, expect, it } from "vitest";
import { fixedChargesDueInMonth, monthlyEquivalentFixed } from "./monthlyFixedCharges";

describe("monthlyFixedCharges", () => {
  it("trimestrielle : équivalent mensuel ÷3", () => {
    expect(
      monthlyEquivalentFixed([
        { amount_cents: 30_000, frequency: "trimestrielle", start_date: "2026-01-01", end_date: null, active: true },
      ]),
    ).toBe(10_000);
  });

  it("échéance trimestrielle : janvier oui, février non", () => {
    const c = {
      amount_cents: 30_000,
      frequency: "trimestrielle" as const,
      start_date: "2026-01-01",
      end_date: null,
      active: true,
    };
    const jan = new Date(Date.UTC(2026, 0, 1));
    const feb = new Date(Date.UTC(2026, 1, 1));
    expect(fixedChargesDueInMonth([c], jan)).toBe(30_000);
    expect(fixedChargesDueInMonth([c], feb)).toBe(0);
  });
});