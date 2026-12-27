/** Affichage tarif prestation (côté public). */
export function formatServicePrice(priceCents: number | null | undefined): string {
  if (priceCents == null) return "Sur devis";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(priceCents / 100);
}