import { describe, expect, it } from "vitest";
import { formatServicePrice } from "@/lib/salon/formatPrice";

describe("formatServicePrice", () => {
  it("sur devis si null", () => {
    expect(formatServicePrice(null)).toBe("Sur devis");
  });
  it("format euro", () => {
    expect(formatServicePrice(7500)).toContain("75");
  });
});