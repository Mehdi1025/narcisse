/** Convertit un tarif saisi en euros (virgule ou point) en centimes entiers. */
export function eurosToCents(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const c = Math.round(raw * 100);
    return c >= 0 && c <= 500_000 ? c : null;
  }
  if (typeof raw !== "string") return null;
  const t = raw.trim().replace(",", ".");
  if (!t) return 0;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 5000) return null;
  const c = Math.round(n * 100);
  return c <= 500_000 ? c : null;
}

export function formatWorkshopPrice(cents: number): string {
  if (cents <= 0) return "Gratuit";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);
}