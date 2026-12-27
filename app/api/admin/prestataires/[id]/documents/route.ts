import { NextResponse } from "next/server";
import { prestataireDocCreateSchema } from "@/lib/admin/schemas/prestataireDocuments";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  PRESTATAIRE_DOC_BUCKET,
  mimeForDocExt,
  prestataireDocumentPath,
} from "@/lib/prestataire/documentStorage";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id: workerId } = await ctx.params;

  const db = createAdminClient();
  const { data, error } = await db
    .from("prestataire_documents")
    .select("*")
    .eq("worker_id", workerId)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ documents: data ?? [] });
}

export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { id: workerId } = await ctx.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = prestataireDocCreateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const ext = parsed.data.extension === "jpeg" ? "jpg" : parsed.data.extension;
  const mime = mimeForDocExt(ext);
  if (!mime) return NextResponse.json({ error: "Format non accepté" }, { status: 400 });

  const db = createAdminClient();
  const { data: worker } = await db.from("workers").select("id").eq("id", workerId).maybeSingle();
  if (!worker) return NextResponse.json({ error: "Prestataire introuvable" }, { status: 404 });

  const { data: doc, error: insErr } = await db
    .from("prestataire_documents")
    .insert({
      worker_id: workerId,
      doc_type: parsed.data.doc_type,
      label: parsed.data.label?.trim() ?? "",
      expires_at: parsed.data.expires_at ?? null,
      uploaded_by: "admin",
    })
    .select("id")
    .single();
  if (insErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  const path = prestataireDocumentPath(workerId, doc.id, ext);
  const { data: signed, error: signErr } = await db.storage.from(PRESTATAIRE_DOC_BUCKET).createSignedUploadUrl(path, {
    upsert: false,
  });
  if (signErr || !signed) return NextResponse.json({ error: "Envoi impossible" }, { status: 500 });

  return NextResponse.json({
    documentId: doc.id,
    path,
    signedUrl: signed.signedUrl,
    token: signed.token,
    contentType: mime,
  });
}