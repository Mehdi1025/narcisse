import { NextResponse } from "next/server";
import JSZip from "jszip";
import { statementMonthSchema } from "@/lib/admin/schemas/statements";
import { csvCell, formatEuroCsv, formatParisDateTime } from "@/lib/finance/parisCsv";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { RECEIPT_BUCKET } from "@/lib/expenses/receiptStorage";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${ym}-01`, toExclusive: `${next}-01` };
}

function bomCsv(lines: string[]) {
  return `\ufeff${lines.join("\r\n")}`;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const month = statementMonthSchema.safeParse(new URL(request.url).searchParams.get("month") ?? "");
  if (!month.success) return NextResponse.json({ error: "Mois invalide (YYYY-MM)" }, { status: 400 });

  const { from, toExclusive } = monthBounds(month.data);
  const db = createAdminClient();

  const { data: recettes, error: rErr } = await db
    .from("finance_entries_all")
    .select("*")
    .gte("recorded_at", `${from}T00:00:00Z`)
    .lt("recorded_at", `${toExclusive}T00:00:00Z`);
  if (rErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  const { data: depenses, error: dErr } = await db
    .from("expenses")
    .select("*")
    .gte("spent_on", from)
    .lt("spent_on", toExclusive);
  if (dErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  const periodMonth = `${month.data}-01`;
  const { data: commissions } = await db.from("prestataire_statements").select("*").eq("period_month", periodMonth);

  const recetteLines = [
    "date;canal;pole;kind;montant_eur;moyen;libelle",
    ...(recettes ?? []).map((r) =>
      [
        csvCell(formatParisDateTime(r.recorded_at)),
        csvCell(r.channel),
        csvCell(r.pole),
        csvCell(r.kind),
        csvCell(formatEuroCsv(r.amount_cents)),
        csvCell(r.payment_method),
        csvCell(r.label ?? ""),
      ].join(";"),
    ),
  ];

  const missingReceipts: string[] = [];
  const depenseLines = [
    "date;libelle;categorie;montant_eur;fournisseur;justificatif",
    ...(depenses ?? []).map((e) => {
      const fileName = e.receipt_path ? e.receipt_path.split("/").pop() ?? "" : "";
      if (!e.receipt_path) missingReceipts.push(e.label);
      return [
        csvCell(e.spent_on),
        csvCell(e.label),
        csvCell(e.category),
        csvCell(formatEuroCsv(e.amount_cents)),
        csvCell(e.supplier ?? ""),
        csvCell(fileName),
      ].join(";");
    }),
  ];

  const commLines = [
    "prestataire;mois;statut;base_eur;commission_eur",
    ...(commissions ?? []).map((s) => {
      return [csvCell(s.worker_id), csvCell(month.data), csvCell(s.status), csvCell(formatEuroCsv(s.total_base_cents)), csvCell(formatEuroCsv(s.total_commission_cents))].join(";");
    }),
  ];

  const zip = new JSZip();
  zip.file("recettes.csv", bomCsv(recetteLines));
  zip.file("depenses.csv", bomCsv(depenseLines));
  zip.file("commissions.csv", bomCsv(commLines));

  const justFolder = zip.folder("justificatifs");
  for (const e of depenses ?? []) {
    if (!e.receipt_path) continue;
    const { data: blob, error } = await db.storage.from(RECEIPT_BUCKET).download(e.receipt_path);
    if (error || !blob) continue;
    const buf = Buffer.from(await blob.arrayBuffer());
    const name = e.receipt_path.split("/").pop() ?? `${e.id}.bin`;
    justFolder?.file(name, buf);
  }

  const totalRecettes = (recettes ?? []).reduce((s, r) => s + r.amount_cents, 0);
  const totalDepenses = (depenses ?? []).reduce((s, e) => s + e.amount_cents, 0);

  zip.file(
    "LISEZMOI.txt",
    [
      `Export comptable Narcisse`,
      `Période : ${month.data}`,
      `Généré : ${formatParisDateTime(new Date().toISOString())}`,
      `Total recettes : ${formatEuroCsv(totalRecettes)} EUR`,
      `Total dépenses : ${formatEuroCsv(totalDepenses)} EUR`,
      missingReceipts.length ? `Dépenses sans justificatif : ${missingReceipts.join(", ")}` : "Toutes les dépenses listées ont un justificatif ou sont sans pièce jointe.",
    ].join("\n"),
  );

  const content = await zip.generateAsync({ type: "nodebuffer" });
  return new NextResponse(new Uint8Array(content), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="export-comptable-${month.data}.zip"`,
    },
  });
}