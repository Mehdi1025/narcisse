import { receiptExtensionSchema } from "@/lib/admin/schemas/expenses";

export const RECEIPT_BUCKET = "justificatifs";
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
};

export function mimeForReceiptExt(ext: string): string | null {
  return EXT_MIME[ext] ?? null;
}

export function parseReceiptExtension(raw: string): string | null {
  const parsed = receiptExtensionSchema.safeParse(raw.toLowerCase());
  if (!parsed.success) return null;
  return parsed.data === "jpeg" ? "jpg" : parsed.data;
}

/** Chemin serveur uniquement : expenses/<yyyy-mm>/<expenseId>.<ext> */
export function expenseReceiptPath(expenseId: string, spentOn: string, ext: string): string {
  const ym = spentOn.slice(0, 7);
  const normalized = parseReceiptExtension(ext) ?? ext;
  return `expenses/${ym}/${expenseId}.${normalized}`;
}

export function isAllowedReceiptMime(mime: string | undefined | null): boolean {
  if (!mime) return false;
  return Object.values(EXT_MIME).includes(mime.toLowerCase());
}