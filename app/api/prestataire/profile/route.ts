import { NextResponse } from "next/server";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";

export async function GET() {
  const auth = await requirePrestataire();
  if ("error" in auth) return auth.error;

  const { data: worker, error } = await auth.supabase.from("workers").select("*").eq("id", auth.workerId).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!worker) return NextResponse.json({ error: "Profil prestataire introuvable" }, { status: 404 });

  return NextResponse.json({
    worker_id: auth.workerId,
    worker: mapWorker(worker as DbWorker),
  });
}