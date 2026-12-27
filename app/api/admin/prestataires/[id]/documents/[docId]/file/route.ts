import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { PRESTATAIRE_DOC_BUCKET } from "@/lib/prestataire/documentStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string; docId: string }> };

export async function GET(_request: Request, ctx: Ctx) {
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
  if (!doc?.file_path) return NextResponse.json({ error: "Fichier absent" }, { status: 404 });

  const { data: signed, error: signErr } = await db.storage.from(PRESTATAIRE_DOC_BUCKET).createSignedUrl(doc.file_path, 60);
  if (signErr || !signed) return NextResponse.json({ error: "Lecture impossible" }, { status: 500 });
  return NextResponse.json({ url: signed.signedUrl });
}