/** Ajoute une ligne au journal interne (admin_note), sans écraser l'existant. */
export function appendAdminNote(existing: string | null | undefined, line: string): string {
  const prev = existing?.trim();
  const next = line.trim();
  if (!next) return prev ?? "";
  if (!prev) return next;
  return `${prev}\n${next}`;
}