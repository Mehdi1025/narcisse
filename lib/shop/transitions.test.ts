import { describe, expect, it } from "vitest";
import { canTransition } from "@/lib/shop/transitions";

const pickup = { fulfillment: "pickup" as const, payment_status: "paid" };
const shipping = { fulfillment: "shipping" as const, payment_status: "paid" };

describe("canTransition", () => {
  it("autorise paid → preparing", () => {
    expect(canTransition("paid", "preparing", pickup).ok).toBe(true);
  });
  it("autorise preparing → ready_pickup (retrait)", () => {
    expect(canTransition("preparing", "ready_pickup", pickup).ok).toBe(true);
  });
  it("autorise preparing → shipped (livraison)", () => {
    expect(canTransition("preparing", "shipped", shipping).ok).toBe(true);
  });
  it("autorise ready_pickup → delivered", () => {
    expect(canTransition("ready_pickup", "delivered", pickup).ok).toBe(true);
  });
  it("autorise shipped → delivered", () => {
    expect(canTransition("shipped", "delivered", shipping).ok).toBe(true);
  });
  it("autorise annulation si paiement en attente", () => {
    expect(canTransition("pending_payment", "cancelled", { ...pickup, payment_status: "pending" }).ok).toBe(true);
  });
  it("autorise remboursement si payé", () => {
    expect(canTransition("preparing", "refunded", pickup).ok).toBe(true);
  });

  it("refuse preparing sans paiement", () => {
    const r = canTransition("paid", "preparing", { ...pickup, payment_status: "pending" });
    expect(r.ok).toBe(false);
  });
  it("refuse delivered si non payé", () => {
    expect(canTransition("ready_pickup", "delivered", { ...pickup, payment_status: "pending" }).ok).toBe(false);
  });
  it("refuse shipped en retrait", () => {
    expect(canTransition("preparing", "shipped", pickup).ok).toBe(false);
  });
  it("refuse ready_pickup en livraison", () => {
    expect(canTransition("preparing", "ready_pickup", shipping).ok).toBe(false);
  });
  it("refuse annulation si déjà payé", () => {
    expect(canTransition("preparing", "cancelled", pickup).ok).toBe(false);
  });
  it("refuse remboursement si non payé", () => {
    expect(canTransition("pending_payment", "refunded", { ...pickup, payment_status: "pending" }).ok).toBe(false);
  });
  it("refuse saut direct paid → delivered", () => {
    expect(canTransition("paid", "delivered", pickup).ok).toBe(false);
  });
});