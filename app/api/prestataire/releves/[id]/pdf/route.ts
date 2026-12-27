import { NextResponse } from "next/server";
import { loadStatementPdfData } from "@/lib/commissions/loadStatementPdfData";
import { renderStatementPdf } from "@/lib/pdf/renderStatementPdf";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requirePrestataire();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const data = await loadStatementPdfData(db, id, { workerId: auth.workerId, prestataireOnly: true });
  if (!data) return NextResponse.json({ error: "Relevé introuvable" }, { status: 404 });

  try {
    const pdf = await renderStatementPdf(data);
    const filename = `releve-${data.periodLabel}.pdf`;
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