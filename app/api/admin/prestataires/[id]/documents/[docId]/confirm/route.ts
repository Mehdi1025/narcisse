import { NextResponse } from "next/server";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  PRESTATAIRE_DOC_BUCKET,
  PRESTATAIRE_DOC_MAX_BYTES,
  isAllowedDocMime,
  prestataireDocumentPath,
} from "@/lib/prestataire/documentStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string; docId: string }> };

export async function POST(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id: workerId, docId } = await ctx.params;

  const db = createAdminClient();
  const { data: doc, error } = await db
    .from("prestataire_documents")
    .select("id, worker_id")
    .eq("id", docId)
    .eq("worker_id", workerId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  if (!doc) return NextResponse.json({ error: "Document introuvable" }, { status: 404 });

  const { data: listed, error: listErr } = await db.storage.from(PRESTATAIRE_DOC_BUCKET).list(workerId, { search: docId });
  if (listErr) return NextResponse.json({ error: "Fichier introuvable" }, { status: 400 });

  const match = (listed ?? []).find((o) => o.name?.startsWith(`${docId}.`));
  if (!match?.name) return NextResponse.json({ error: "Envoyez le fichier avant de confirmer" }, { status: 400 });

  const fullPath = prestataireDocumentPath(workerId, docId, match.name.slice(docId.length + 1));
  const meta = match.metadata as { size?: number; mimetype?: string } | null;
  const mime = meta?.mimetype;
  const size = typeof meta?.size === "number" ? meta.size : undefined;

  if (!mime || size === undefined) {
    await db.storage.from(PRESTATAIRE_DOC_BUCKET).remove([`${workerId}/${match.name}`]);
    return NextResponse.json({ error: "Métadonnées du fichier incomplètes" }, { status: 400 });
  }
  if (!isAllowedDocMime(mime) || size > PRESTATAIRE_DOC_MAX_BYTES) {
    await db.storage.from(PRESTATAIRE_DOC_BUCKET).remove([`${workerId}/${match.name}`]);
    return NextResponse.json({ error: "Fichier non accepté" }, { status: 400 });
  }

  const { error: upErr } = await db.from("prestataire_documents").update({ file_path: fullPath }).eq("id", docId);
  if (upErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  return NextResponse.json({ file_path: fullPath });
}