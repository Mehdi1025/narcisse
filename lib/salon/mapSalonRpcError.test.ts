import { describe, expect, it } from "vitest";
import { mapSalonRpcError } from "@/lib/salon/mapSalonRpcError";

describe("mapSalonRpcError", () => {
  it("409 pour CRENEAU_INDISPONIBLE", () => {
    const r = mapSalonRpcError({ message: "CRENEAU_INDISPONIBLE" });
    expect(r.status).toBe(409);
  });
  it("409 pour SQLSTATE 23P01 / reservations_no_overlap", () => {
    expect(mapSalonRpcError({ code: "23P01", message: "conflict" }).status).toBe(409);
    expect(mapSalonRpcError({ message: "reservations_no_overlap violated" }).status).toBe(409);
  });
  it("400 pour CRENEAU_PASSE", () => {
    expect(mapSalonRpcError({ message: "CRENEAU_PASSE" }).status).toBe(400);
  });
  it("message générique pour erreur inconnue", () => {
    const r = mapSalonRpcError({ message: "Commande introuvable" });
    expect(r.status).toBe(400);
    expect(r.message).not.toContain("Commande");
  });
});