import { NextResponse } from "next/server";
import { loadStatementPdfData } from "@/lib/commissions/loadStatementPdfData";
import { renderStatementPdf } from "@/lib/pdf/renderStatementPdf";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const data = await loadStatementPdfData(db, id);
  if (!data) return NextResponse.json({ error: "Relevé introuvable" }, { status: 404 });

  try {
    const pdf = await renderStatementPdf(data);
    const filename = `releve-${data.periodLabel}-${data.workerName.replace(/\s+/g, "-")}.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  }
}