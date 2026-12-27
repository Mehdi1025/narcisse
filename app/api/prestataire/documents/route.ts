import { NextResponse } from "next/server";
import { prestataireDocCreateSchema } from "@/lib/admin/schemas/prestataireDocuments";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requirePrestataire } from "@/lib/auth/requirePrestataire";
import {
  PRESTATAIRE_DOC_BUCKET,
  mimeForDocExt,
  prestataireDocumentPath,
} from "@/lib/prestataire/documentStorage";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const auth = await requirePrestataire();
  if ("error" in auth) return auth.error;

  const db = createAdminClient();
  const { data, error } = await db
    .from("prestataire_documents")
    .select("*")
    .eq("worker_id", auth.workerId)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  return NextResponse.json({ documents: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requirePrestataire();
  if ("error" in auth) return auth.error;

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
  const { data: doc, error: insErr } = await db
    .from("prestataire_documents")
    .insert({
      worker_id: auth.workerId,
      doc_type: parsed.data.doc_type,
      label: parsed.data.label?.trim() ?? "",
      expires_at: parsed.data.expires_at ?? null,
      uploaded_by: "prestataire",
    })
    .select("id")
    .single();
  if (insErr) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });

  const path = prestataireDocumentPath(auth.workerId, doc.id, ext);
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