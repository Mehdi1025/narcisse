import { describe, expect, it } from "vitest";
import { isOrderCancelledRpcError } from "@/lib/shop/isOrderCancelledRpcError";

describe("isOrderCancelledRpcError", () => {
  it("reconnaît ORDER_CANCELLED", () => {
    expect(isOrderCancelledRpcError({ message: "ORDER_CANCELLED", code: "P0001" })).toBe(true);
  });

  it("ignore P0001 sans message d'annulation", () => {
    expect(isOrderCancelledRpcError({ message: "Commande introuvable", code: "P0001" })).toBe(false);
  });
});