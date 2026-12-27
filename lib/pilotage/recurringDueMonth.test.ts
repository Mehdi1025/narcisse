import { describe, expect, it } from "vitest";
import { isRecurringChargeDueMonth } from "./recurringDueMonth";

const d = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1));

describe("isRecurringChargeDueMonth", () => {
  it("trimestrielle depuis janvier", () => {
    const start = d(2026, 1);
    expect(isRecurringChargeDueMonth("trimestrielle", start, d(2026, 1))).toBe(true);
    expect(isRecurringChargeDueMonth("trimestrielle", start, d(2026, 2))).toBe(false);
    expect(isRecurringChargeDueMonth("trimestrielle", start, d(2026, 4))).toBe(true);
  });
});