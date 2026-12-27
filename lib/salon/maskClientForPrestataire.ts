/** Vue cliente minimale pour l'espace prestataire (sans e-mail). */
export function maskClientForPrestataire(name: string, phone: string): { name: string; phone: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "—";
  const last = parts.length > 1 ? parts[parts.length - 1]! : "";
  const display = last ? `${first} ${last[0]!.toUpperCase()}.` : first;
  return { name: display, phone };
}