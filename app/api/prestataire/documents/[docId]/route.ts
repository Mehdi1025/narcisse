import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import { PRESTATAIRE_DOC_BUCKET } from "@/lib/prestataire/documentStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ docId: string }> };

export async function DELETE(_request: Request, ctx: Ctx) {
  const auth = await requirePrestataire();
  if ("error" in auth) return auth.error;
  const { docId } = await ctx.params;

  const db = createAdminClient();
  const { data: doc, error } = await db
    .from("prestataire_documents")
    .select("file_path, uploaded_by")
    .eq("id", docId)
    .eq("worker_id", auth.workerId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!doc) return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
  if (doc.uploaded_by !== "prestataire") {
    return NextResponse.json({ error: "Seuls vos envois peuvent être supprimés" }, { status: 403 });
  }

  if (doc.file_path) await db.storage.from(PRESTATAIRE_DOC_BUCKET).remove([doc.file_path]);
  await db.from("prestataire_documents").delete().eq("id", docId);
  return NextResponse.json({ ok: true });
}