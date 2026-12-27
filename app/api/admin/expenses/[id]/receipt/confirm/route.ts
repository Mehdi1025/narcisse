import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  RECEIPT_BUCKET,
  RECEIPT_MAX_BYTES,
  isAllowedReceiptMime,
  parseReceiptExtension,
} from "@/lib/expenses/receiptStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { data: expense, error } = await db.from("expenses").select("id, spent_on").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!expense) return NextResponse.json({ error: "Dépense introuvable" }, { status: 404 });

  const folder = `expenses/${expense.spent_on.slice(0, 7)}`;
  const { data: listed, error: listErr } = await db.storage.from(RECEIPT_BUCKET).list(folder, { search: expense.id });
  if (listErr) return NextResponse.json({ error: "Fichier introuvable" }, { status: 400 });

  const match = (listed ?? []).find((o) => o.name?.startsWith(`${expense.id}.`));
  if (!match?.name) return NextResponse.json({ error: "Envoyez le fichier avant de confirmer" }, { status: 400 });

  const fullPath = `${folder}/${match.name}`;
  const extPart = match.name.slice(expense.id.length + 1);
  const ext = parseReceiptExtension(extPart);
  if (!ext) {
    await db.storage.from(RECEIPT_BUCKET).remove([fullPath]);
    return NextResponse.json({ error: "Extension non acceptée" }, { status: 400 });
  }

  const meta = match.metadata as { size?: number; mimetype?: string } | null;
  const mime = meta?.mimetype;
  const size = typeof meta?.size === "number" ? meta.size : undefined;

  if (!mime || size === undefined) {
    await db.storage.from(RECEIPT_BUCKET).remove([fullPath]);
    return NextResponse.json({ error: "Métadonnées du fichier incomplètes" }, { status: 400 });
  }

  if (!isAllowedReceiptMime(mime)) {
    await db.storage.from(RECEIPT_BUCKET).remove([fullPath]);
    return NextResponse.json({ error: "Type de fichier non accepté" }, { status: 400 });
  }

  if (size > RECEIPT_MAX_BYTES) {
    await db.storage.from(RECEIPT_BUCKET).remove([fullPath]);
    return NextResponse.json({ error: "Fichier trop volumineux (max 10 Mo)" }, { status: 400 });
  }

  const { error: upErr } = await db.from("expenses").update({ receipt_path: fullPath }).eq("id", id);
  if (upErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ receipt_path: fullPath });
}