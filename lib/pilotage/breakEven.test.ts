import { describe, expect, it } from "vitest";
import { computeBreakEven } from "./breakEven";

describe("computeBreakEven", () => {
  it("calcule le CA nécessaire avec marge 50 %", () => {
    const r = computeBreakEven({
      fixedChargesCents: 500_000,
      revenueCents: 400_000,
      variableCostsCents: 200_000,
      encaissementCount: 12,
      projectedRevenueCents: 400_000,
    });
    expect(r.marginRate).toBeCloseTo(0.5);
    expect(r.requiredRevenueCents).toBe(1_000_000);
    expect(r.covered).toBe(false);
    expect(r.shortfallCents).toBe(600_000);
    expect(r.projectedRevenueCents).toBe(400_000);
  });
});