import { z } from "zod";

export const PRESTATAIRE_DOC_BUCKET = "prestataires";
export const PRESTATAIRE_DOC_MAX_BYTES = 10 * 1024 * 1024;

export const docExtensionSchema = z.enum(["pdf", "jpg", "jpeg", "png", "heic"]);

const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
};

export function mimeForDocExt(ext: string): string | null {
  return EXT_MIME[ext] ?? null;
}

export function prestataireDocumentPath(workerId: string, docId: string, ext: string): string {
  const normalized = ext === "jpeg" ? "jpg" : ext;
  return `${workerId}/${docId}.${normalized}`;
}

export function isAllowedDocMime(mime: string | undefined | null): boolean {
  if (!mime) return false;
  return Object.values(EXT_MIME).includes(mime.toLowerCase());
}