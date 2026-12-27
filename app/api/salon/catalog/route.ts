import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { loadSalonCatalogFromDb } from "@/lib/salon/loadCatalog";

export async function GET() {
  const admin = await requireAdmin();
  if ("error" in admin) {
    const emp = await requirePrestataire();
    if ("error" in emp) return emp.error;
  }

  try {
    const catalog = await loadSalonCatalogFromDb();
    return NextResponse.json(catalog);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}