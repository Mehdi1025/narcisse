import { describe, expect, it } from "vitest";
import { canSalonStatusTransition } from "@/lib/salon/reservationTransitions";

describe("canSalonStatusTransition", () => {
  it("refuse toute transition vers confirmee", () => {
    expect(canSalonStatusTransition("admin", "a_affecter", "confirmee", { hasWorker: true })).toBe(false);
  });

  it("admin : confirmee → en_cours", () => {
    expect(canSalonStatusTransition("admin", "confirmee", "en_cours", { hasWorker: true })).toBe(true);
  });

  it("admin : a_affecter → annulee sans worker", () => {
    expect(canSalonStatusTransition("admin", "a_affecter", "annulee", { hasWorker: false })).toBe(true);
  });

  it("employée : confirmee → en_cours si sienne", () => {
    expect(canSalonStatusTransition("employee", "confirmee", "en_cours", { ownsReservation: true, hasWorker: true })).toBe(
      true,
    );
  });

  it("employée : jamais annulee", () => {
    expect(canSalonStatusTransition("employee", "confirmee", "annulee", { ownsReservation: true, hasWorker: true })).toBe(
      false,
    );
  });

  it("en_cours sans worker_id refusé", () => {
    expect(canSalonStatusTransition("admin", "confirmee", "en_cours", { hasWorker: false })).toBe(false);
  });
});