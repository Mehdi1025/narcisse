import { describe, expect, it } from "vitest";
import { computePilotage, type PilotageComputeInput } from "./computePilotage";
import { parisWallToUtc } from "@/lib/time/paris";

const VISAGE = "svc-visage";
const BROWLIFT = "svc-browlift";
const WORKER = "worker-1";

function buildJan2027Fixture(): PilotageComputeInput {
  const reservations = [
    {
      id: "r-visage-1",
      status: "terminee",
      service_id: VISAGE,
      service_name: "Visage",
      worker_id: WORKER,
      duration_minutes: 60,
      price_cents: 10_000,
      consumables_cost_cents: 800,
      start_at: parisWallToUtc("2027-01-11", 10, 0).toISOString(),
    },
    {
      id: "r-browlift",
      status: "terminee",
      service_id: BROWLIFT,
      service_name: "Browlift",
      worker_id: WORKER,
      duration_minutes: 60,
      price_cents: 6_000,
      consumables_cost_cents: 500,
      start_at: parisWallToUtc("2027-01-12", 10, 0).toISOString(),
    },
    {
      id: "r-visage-offert",
      status: "terminee",
      service_id: VISAGE,
      service_name: "Visage",
      worker_id: WORKER,
      duration_minutes: 60,
      price_cents: 10_000,
      consumables_cost_cents: 800,
      start_at: parisWallToUtc("2027-01-13", 10, 0).toISOString(),
    },
    {
      id: "r-visage-futur",
      status: "confirmee",
      service_id: VISAGE,
      service_name: "Visage",
      worker_id: WORKER,
      duration_minutes: 60,
      price_cents: 10_000,
      consumables_cost_cents: 800,
      start_at: parisWallToUtc("2027-01-20", 10, 0).toISOString(),
    },
  ];

  const reservationEncaissement = new Map<string, number>([
    ["r-visage-1", 10_000],
    ["r-browlift", 6_000],
    ["r-visage-offert", 0],
  ]);

  const financeEntries = [
    {
      id: "f-shop",
      amount_cents: 5_000,
      recorded_at: parisWallToUtc("2027-01-06", 12, 0).toISOString(),
      channel: "boutique",
      ref_id: "order-1",
      ref_type: "shop_order",
    },
    {
      id: "f-visage",
      amount_cents: 10_000,
      recorded_at: parisWallToUtc("2027-01-11", 18, 0).toISOString(),
      channel: "salon",
      ref_id: "r-visage-1",
      ref_type: "reservation",
    },
    {
      id: "f-brow",
      amount_cents: 6_000,
      recorded_at: parisWallToUtc("2027-01-12", 18, 0).toISOString(),
      channel: "salon",
      ref_id: "r-browlift",
      ref_type: "reservation",
    },
  ];

  return {
    month: "2027-01",
    recurringCharges: [
      {
        amount_cents: 102_000,
        frequency: "mensuelle",
        start_date: "2027-01-01",
        end_date: null,
        active: true,
      },
      {
        amount_cents: 36_000,
        frequency: "trimestrielle",
        start_date: "2027-01-01",
        end_date: null,
        active: true,
      },
      {
        amount_cents: 24_000,
        frequency: "annuelle",
        start_date: "2027-01-01",
        end_date: null,
        active: true,
      },
    ],
    recurringChargesOutflow: [
      {
        amount_cents: 102_000,
        frequency: "mensuelle",
        due_day: 5,
        start_date: "2027-01-01",
        end_date: null,
        active: true,
      },
      {
        amount_cents: 36_000,
        frequency: "trimestrielle",
        due_day: 10,
        start_date: "2027-01-01",
        end_date: null,
        active: true,
      },
      {
        amount_cents: 24_000,
        frequency: "annuelle",
        due_day: 15,
        start_date: "2027-01-01",
        end_date: null,
        active: true,
      },
    ],
    financeEntries,
    reservations,
    reservationEncaissement,
    shopCogsLines: [{ quantity: 1, cost_cents: 2_000 }],
    serviceRates: [{ worker_id: WORKER, service_id: BROWLIFT, rate: 50 }],
    workerRates: new Map([[WORKER, 40]]),
    expenses: [],
    settings: {
      treasury_balance_cents: 500_000,
      treasury_balance_date: "2027-01-01",
      treasury_alert_cents: 300_000,
      commission_payment_day: 5,
    },
  };
}

function balanceOn(series: { ymd: string; balance_cents: number }[], ymd: string): number | undefined {
  return series.find((p) => p.ymd === ymd)?.balance_cents;
}

describe("pilotage janvier 2027 (cahier R4)", () => {
  const input = buildJan2027Fixture();
  const snap = computePilotage(input, { todayYmd: "2027-01-01" });

  it("point mort — charges lissées, CA, variables, marge, objectif, manque, projeté", () => {
    expect(snap.fixedChargesMonthlyCents).toBe(116_000);
    expect(snap.revenueCents).toBe(21_000);
    expect(snap.variableCostsCents).toBe(11_100);
    expect(snap.variableBreakdown).toEqual({ commissions: 7_000, consumables: 2_100, shopCogs: 2_000 });
    expect(snap.breakEven.marginRate).toBeCloseTo(99 / 210, 6);
    expect(snap.breakEven.requiredRevenueCents).toBe(246_061);
    expect(snap.breakEven.shortfallCents).toBe(225_061);
    expect(snap.projectedRevenueCents).toBe(31_000);
    expect(snap.breakEven.message).toMatch(/2[\s\u202f]250,61/);
  });

  it("trésorerie 90 j — jalons et alerte", () => {
    const { series, alertDate } = snap.treasury;
    expect(balanceOn(series, "2027-01-05")).toBe(398_000);
    expect(balanceOn(series, "2027-01-06")).toBe(403_000);
    expect(balanceOn(series, "2027-01-10")).toBe(367_000);
    expect(balanceOn(series, "2027-01-11")).toBe(377_000);
    expect(balanceOn(series, "2027-01-12")).toBe(383_000);
    expect(balanceOn(series, "2027-01-15")).toBe(359_000);
    expect(balanceOn(series, "2027-01-20")).toBe(369_000);
    expect(balanceOn(series, "2027-02-05")).toBe(260_000);
    expect(balanceOn(series, "2027-03-05")).toBe(158_000);
    expect(balanceOn(series, "2027-04-10")).toBeUndefined();
    expect(alertDate).toBe("2027-02-05");
    expect(snap.treasury.alertCents).toBe(300_000);
    expect(snap.treasury.balanceCents).toBe(500_000);
  });

  it("rentabilité par prestation", () => {
    const visage = snap.serviceProfitability.find((r) => r.service_id === VISAGE)!;
    const brow = snap.serviceProfitability.find((r) => r.service_id === BROWLIFT)!;
    expect(visage.reservation_count).toBe(2);
    expect(visage.hours).toBe(2);
    expect(visage.revenue_cents).toBe(10_000);
    expect(visage.revenue_per_hour_cents).toBe(5_000);
    expect(visage.commission_cents).toBe(4_000);
    expect(visage.consumables_cents).toBe(1_600);
    expect(visage.margin_cents).toBe(4_400);
    expect(visage.margin_per_hour_cents).toBe(2_200);

    expect(brow.reservation_count).toBe(1);
    expect(brow.hours).toBe(1);
    expect(brow.revenue_cents).toBe(6_000);
    expect(brow.revenue_per_hour_cents).toBe(6_000);
    expect(brow.commission_cents).toBe(3_000);
    expect(brow.consumables_cents).toBe(500);
    expect(brow.margin_cents).toBe(2_500);
    expect(brow.margin_per_hour_cents).toBe(2_500);
  });
});