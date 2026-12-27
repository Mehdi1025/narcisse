import { NextResponse } from "next/server";
import { z } from "zod";
import { receiptExtensionSchema } from "@/lib/admin/schemas/expenses";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  RECEIPT_BUCKET,
  expenseReceiptPath,
  isAllowedReceiptMime,
  mimeForReceiptExt,
} from "@/lib/expenses/receiptStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

const postBodySchema = z.object({
  extension: receiptExtensionSchema,
  replace: z.boolean().optional(),
});

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { data: expense, error } = await db.from("expenses").select("receipt_path").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!expense?.receipt_path) return NextResponse.json({ error: "Aucun justificatif" }, { status: 404 });

  const { data: signed, error: signErr } = await db.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(expense.receipt_path, 60);
  if (signErr || !signed) return NextResponse.json({ error: "Lecture impossible" }, { status: 500 });
  return NextResponse.json({ url: signed.signedUrl });
}

export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const ext = parsed.data.extension === "jpeg" ? "jpg" : parsed.data.extension;
  const mime = mimeForReceiptExt(ext);
  if (!mime) return NextResponse.json({ error: "Format non accepté" }, { status: 400 });

  const db = createAdminClient();
  const { data: expense, error } = await db.from("expenses").select("id, spent_on, receipt_path").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!expense) return NextResponse.json({ error: "Dépense introuvable" }, { status: 404 });

  if (expense.receipt_path && !parsed.data.replace) {
    return NextResponse.json(
      { error: "Un justificatif existe déjà. Utilisez « Remplacer » pour en envoyer un nouveau." },
      { status: 409 },
    );
  }

  if (expense.receipt_path) {
    await db.storage.from(RECEIPT_BUCKET).remove([expense.receipt_path]);
    await db.from("expenses").update({ receipt_path: null }).eq("id", id);
  }

  const path = expenseReceiptPath(expense.id, expense.spent_on, ext);
  const { data: signed, error: signErr } = await db.storage.from(RECEIPT_BUCKET).createSignedUploadUrl(path, {
    upsert: false,
  });
  if (signErr || !signed) return NextResponse.json({ error: "Envoi impossible" }, { status: 500 });

  return NextResponse.json({
    path,
    signedUrl: signed.signedUrl,
    token: signed.token,
    contentType: mime,
  });
}

export async function PUT() {
  return NextResponse.json({ error: "Utilisez POST puis confirm" }, { status: 405 });
}