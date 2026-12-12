import { NextResponse } from "next/server";
import { loadSalonCatalogFromDb } from "@/lib/salon/loadCatalog";

export async function GET() {
  try {
    const { services } = await loadSalonCatalogFromDb();
    return NextResponse.json({
      services: services.map((s) => ({
        id: s.id,
        name: s.name,
        pole: s.pole,
        duration_minutes: s.duration,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 });
  }
}