import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

function csvEscape(v: string): string {
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const db = createAdminClient();
  const { data, error } = await db
    .from("clients")
    .select("name, phone, email, marketing_consent, anonymized_at, created_at")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const header = "nom,telephone,email,consentement_marketing,anonymisee,date_creation";
  const lines = (data ?? []).map((c) =>
    [
      csvEscape(c.name ?? ""),
      csvEscape(c.phone ?? ""),
      csvEscape(c.email ?? ""),
      c.marketing_consent ? "oui" : "non",
      c.anonymized_at ? "oui" : "non",
      csvEscape(c.created_at ?? ""),
    ].join(","),
  );
  const body = `\uFEFF${header}\n${lines.join("\n")}`;
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="clientes-narcisse.csv"',
    },
  });
}