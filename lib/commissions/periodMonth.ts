/** 1ᵉʳ jour du mois (aligné SQL period_month). */
export function periodMonthFromQuery(monthYm: string): string {
  return `${monthYm}-01`;
}