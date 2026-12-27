/** Identifiants affichés à l’écran → e-mails techniques Supabase Auth. */
const EMAIL_BY_USERNAME: Record<string, string> = {
  admin: "admin@narcisse.local",
};

export function resolveLoginEmail(identifier: string): string | null {
  const raw = identifier.trim().toLowerCase();
  if (!raw) return null;
  if (raw.includes("@")) return raw;
  const compact = raw.replace(/\s+/g, " ");
  const key = compact.replace(/\s/g, "");
  return EMAIL_BY_USERNAME[compact] ?? EMAIL_BY_USERNAME[key] ?? null;
}

import type { Profile } from "@/lib/app/types";

export function dashboardForProfile(profile: Profile): "/admin" | "/prestataire" {
  return profile === "admin" ? "/admin" : "/prestataire";
}

/** Anciennes URLs → nouvelles (après login ou redirection). */
export function normalizeAppPath(path: string | null): "/admin" | "/prestataire" | null {
  if (!path) return null;
  if (path.startsWith("/dashboard_admin")) return "/admin";
  if (
    path.startsWith("/dashboard_employe") ||
    path.startsWith("/dashboard_lina") ||
    path.startsWith("/dashboard_travailleuse") ||
    path === "/dashboard" ||
    path.startsWith("/dashboard/")
  ) {
    return "/prestataire";
  }
  if (path === "/admin" || path.startsWith("/admin/")) return "/admin";
  if (path === "/prestataire" || path.startsWith("/prestataire/")) return "/prestataire";
  return null;
}