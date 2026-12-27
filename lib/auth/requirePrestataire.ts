import { NextResponse } from "next/server";
import { loadProfileFromSession } from "@/lib/auth/loadProfile";
import { createClient } from "@/lib/supabase/server";

export async function requirePrestataire() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Non authentifié" }, { status: 401 }) };

  const row = await loadProfileFromSession(supabase);
  if (!row || row.role !== "employee" || !row.worker_id) {
    return { error: NextResponse.json({ error: "Réservé aux prestataires" }, { status: 403 }) };
  }

  const { data: isPrest, error: rpcErr } = await supabase.rpc("is_prestataire");
  if (rpcErr || !isPrest) {
    return { error: NextResponse.json({ error: "Compte prestataire inactif" }, { status: 403 }) };
  }

  return { supabase, user, workerId: row.worker_id };
}