import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { PRESTATAIRE_DOC_BUCKET } from "@/lib/prestataire/documentStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string; docId: string }> };

export async function DELETE(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id: workerId, docId } = await ctx.params;

  const db = createAdminClient();
  const { data: doc, error } = await db
    .from("prestataire_documents")
    .select("file_path")
    .eq("id", docId)
    .eq("worker_id", workerId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!doc) return NextResponse.json({ error: "Document introuvable" }, { status: 404 });

  if (doc.file_path) await db.storage.from(PRESTATAIRE_DOC_BUCKET).remove([doc.file_path]);
  const { error: delErr } = await db.from("prestataire_documents").delete().eq("id", docId);
  if (delErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ ok: true });
}