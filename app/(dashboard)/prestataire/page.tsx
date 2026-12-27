import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PrestataireApp from "@/components/app/PrestataireApp";
import { loadProfileFromSession } from "@/lib/auth/loadProfile";
import { profileFromRow } from "@/lib/auth/session";
import { mapWorker, type DbWorker } from "@/lib/salon/mapDbToAppState";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Espace prestataire" };

export default async function PrestatairePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/prestataire");

  const row = await loadProfileFromSession(supabase);
  const appProfile = profileFromRow(row);
  if (appProfile === "admin") redirect("/admin");
  if (appProfile !== "prestataire" || !row?.worker_id) redirect("/login");

  const { data: worker } = await supabase.from("workers").select("*").eq("id", row.worker_id).maybeSingle();
  if (!worker) redirect("/login?error=profil");

  const mapped = mapWorker(worker as DbWorker);

  return (
    <PrestataireApp workerId={row.worker_id} displayName={mapped.name} initials={mapped.initials} />
  );
}