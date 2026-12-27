import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function requireWorkshopRegistrationsAccess(
  _workshopId: string,
): Promise<{ supabase: Supabase } | { error: NextResponse }> {
  const admin = await requireAdmin();
  if ("error" in admin) return admin;
  return { supabase: admin.supabase };
}