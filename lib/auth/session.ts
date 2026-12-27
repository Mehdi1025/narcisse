import type { Profile } from "@/lib/app/types";
import type { ProfileRow } from "@/lib/supabase/database.types";

export type DbRole = "admin" | "employee";

/** Rôle en base → profil application (admin / prestataire). */
export function profileFromRow(row: Pick<ProfileRow, "role" | "worker_id"> | null): Profile | null {
  if (!row) return null;
  const role = String(row.role);
  if (role === "admin") return "admin";
  if (role === "employee" && row.worker_id) return "prestataire";
  return null;
}

export function dashboardPathForRow(row: Pick<ProfileRow, "role" | "worker_id"> | null): "/admin" | "/prestataire" | null {
  if (!row) return null;
  return row.role === "admin" ? "/admin" : row.role === "employee" ? "/prestataire" : null;
}