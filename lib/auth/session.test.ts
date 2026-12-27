import { describe, expect, it } from "vitest";
import { dashboardPathForRow, profileFromRow } from "@/lib/auth/session";

describe("profileFromRow", () => {
  it('retourne "admin" pour role admin', () => {
    expect(profileFromRow({ role: "admin", worker_id: null })).toBe("admin");
  });

  it('retourne "prestataire" pour employee avec worker_id', () => {
    expect(profileFromRow({ role: "employee", worker_id: "abc-uuid" })).toBe("prestataire");
  });

  it("retourne null sans worker_id employé", () => {
    expect(profileFromRow({ role: "employee", worker_id: null })).toBeNull();
  });
});

describe("dashboardPathForRow", () => {
  it("pointe vers /prestataire pour les employés", () => {
    expect(dashboardPathForRow({ role: "employee", worker_id: "w1" })).toBe("/prestataire");
  });
});