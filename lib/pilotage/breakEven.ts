export type BreakEvenInput = {
  fixedChargesCents: number;
  revenueCents: number;
  variableCostsCents: number;
  encaissementCount: number;
  /** CA sur 3 mois si fallback marge */
  revenue3mCents?: number;
  variable3mCents?: number;
  encaissementCount3m?: number;
};

export type BreakEvenResult = {
  marginRate: number | null;
  requiredRevenueCents: number | null;
  covered: boolean;
  message: string;
};

export function computeBreakEven(input: BreakEvenInput): BreakEvenResult {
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
      message: "Pas assez d'encaissements pour estimer le point mort.",
    };
  }

  const marginRate = (rev - varCost) / rev;
  if (marginRate <= 0) {
    return {
      marginRate,
      requiredRevenueCents: null,
      covered: false,
      message: "Les coûts variables dépassent le chiffre d'affaires : marge négative.",
    };
  }

  const required = Math.ceil(input.fixedChargesCents / marginRate);
  const covered = input.revenueCents >= required;
  const gap = required - input.revenueCents;

  let message: string;
  if (covered) {
    message = `Objectif mensuel atteint (${(required / 100).toFixed(0)} € nécessaires).`;
  } else {
    message = `Il manque ${(gap / 100).toFixed(0)} € au rythme actuel.`;
  }

  return { marginRate, requiredRevenueCents: required, covered, message };
}