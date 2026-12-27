import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { StatementPdfData } from "@/lib/pdf/statementDocument";

type AdminDb = SupabaseClient<Database>;

export async function loadStatementPdfData(
  db: AdminDb,
  statementId: string,
  opts?: { workerId?: string; prestataireOnly?: boolean },
): Promise<StatementPdfData | null> {
  const { data: st, error } = await db.from("prestataire_statements").select("*").eq("id", statementId).maybeSingle();
  if (error || !st) return null;

  if (opts?.workerId && st.worker_id !== opts.workerId) return null;
  if (opts?.prestataireOnly && !["valide", "paye"].includes(st.status)) return null;

  const { data: lines } = await db
    .from("prestataire_statement_lines")
    .select("performed_at, service_name, base_cents, rate, commission_cents")
    .eq("statement_id", statementId)
    .order("performed_at", { ascending: true });

  const { data: worker } = await db.from("workers").select("name").eq("id", st.worker_id).maybeSingle();

  const periodLabel = st.period_month.slice(0, 7);
  return {
    workerName: worker?.name ?? st.worker_id,
    periodLabel,
    lines: (lines ?? []).map((l) => ({
      performed_at: l.performed_at,
      service_name: l.service_name,
      base_cents: l.base_cents,
      rate: Number(l.rate),
      commission_cents: l.commission_cents,
    })),
    total_base_cents: st.total_base_cents,
    total_commission_cents: st.total_commission_cents,
    status: st.status,
  };
}