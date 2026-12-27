export type BreakEvenInput = {
  fixedChargesCents: number;
  revenueCents: number;
  variableCostsCents: number;
  encaissementCount: number;
  /** CA sur 3 mois si fallback marge */
  revenue3mCents?: number;
  variable3mCents?: number;
  encaissementCount3m?: number;
  projectedRevenueCents?: number;
  revenueByDay?: { ymd: string; cents: number }[];
};

export type BreakEvenResult = {
  marginRate: number | null;
  requiredRevenueCents: number | null;
  covered: boolean;
  shortfallCents: number | null;
  projectedRevenueCents: number;
  coveredOn: string | null;
  message: string;
  usedThreeMonthFallback: boolean;
};

function formatEuro(cents: number): string {
  return (cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function computeBreakEven(input: BreakEvenInput): BreakEvenResult {
  const projectedRevenueCents = input.projectedRevenueCents ?? input.revenueCents;

  const useFallback =
    input.encaissementCount < 10 &&
    input.revenue3mCents != null &&
    input.variable3mCents != null &&
    (input.encaissementCount3m ?? 0) > 0;

  const rev = useFallback ? input.revenue3mCents! : input.revenueCents;
  const varCost = useFallback ? input.variable3mCents! : input.variableCostsCents;

  if (rev <= 0) {
    return {
      marginRate: null,
      requiredRevenueCents: null,
      covered: false,
      shortfallCents: null,
      projectedRevenueCents,
      coveredOn: null,
      message: "Pas assez d'encaissements pour estimer le point mort.",
      usedThreeMonthFallback: useFallback,
    };
  }

  const marginRate = (rev - varCost) / rev;
  if (marginRate <= 0) {
    return {
      marginRate,
      requiredRevenueCents: null,
      covered: false,
      shortfallCents: null,
      projectedRevenueCents,
      coveredOn: null,
      message: "Les coûts variables dépassent le chiffre d'affaires : marge négative.",
      usedThreeMonthFallback: useFallback,
    };
  }

  const required = Math.ceil(input.fixedChargesCents / marginRate);
  const covered = input.revenueCents >= required;
  const shortfallCents = covered ? 0 : required - input.revenueCents;

  let coveredOn: string | null = null;
  if (input.revenueByDay?.length) {
    let cum = 0;
    for (const d of input.revenueByDay) {
      cum += d.cents;
      if (cum >= required) {
        coveredOn = d.ymd;
        break;
      }
    }
  }

  let message: string;
  if (covered && coveredOn) {
    const [, mo, da] = coveredOn.split("-");
    message = `Mois couvert le ${da}/${mo}.`;
  } else if (covered) {
    message = `Mois couvert (${formatEuro(required)} € nécessaires).`;
  } else if (projectedRevenueCents >= required) {
    message = `Couvert avec les RDV confirmés (projeté ${formatEuro(projectedRevenueCents)} €).`;
  } else {
    message = `Il manque ${formatEuro(shortfallCents)} €.`;
  }

  return {
    marginRate,
    requiredRevenueCents: required,
    covered,
    shortfallCents: covered ? 0 : shortfallCents,
    projectedRevenueCents,
    coveredOn,
    message,
    usedThreeMonthFallback: useFallback,
  };
}