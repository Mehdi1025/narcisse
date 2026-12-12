import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { requireEmployee } from "@/lib/auth/requireEmployee";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function requireWorkshopRegistrationsAccess(
  workshopId: string,
): Promise<{ supabase: Supabase } | { error: NextResponse }> {
  const admin = await requireAdmin();
  if (!("error" in admin)) {
    return { supabase: admin.supabase };
  }

  const emp = await requireEmployee();
  if ("error" in emp) return emp;

  const { data: w } = await emp.supabase
    .from("workshops")
    .select("id")
    .eq("id", workshopId)
    .eq("proposed_by", emp.workerId)
    .maybeSingle();
  if (!w) return { error: NextResponse.json({ error: "Atelier introuvable" }, { status: 404 }) };

  return { supabase: emp.supabase };
}