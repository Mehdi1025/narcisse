"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field } from "../ui";

type ServiceProfitRow = {
  service_id: string;
  service_name: string;
  reservation_count: number;
  hours: number;
  revenue_cents: number;
  revenue_per_hour_cents: number;
  commission_cents: number;
  consumables_cents: number;
  margin_cents: number;
  margin_per_hour_cents: number;
  needs_review: boolean;
};

type PilotageData = {
  month: string;
  breakEven: {
    marginRate: number | null;
    requiredRevenueCents: number | null;
    covered: boolean;
    shortfallCents: number | null;
    projectedRevenueCents: number;
    coveredOn: string | null;
    message: string;
    usedThreeMonthFallback: boolean;
  };
  fixedChargesMonthlyCents: number;
  revenueCents: number;
  variableCostsCents: number;
  variableBreakdown: { commissions: number; consumables: number; shopCogs: number };
  projectedRevenueCents: number;
  treasury: {
    series: { ymd: string; balance_cents: number }[];
    alertDate: string | null;
    balanceCents: number;
    alertCents: number;
    startDate: string;
  };
  serviceProfitability: ServiceProfitRow[];
  obligations: { id: string; label: string; due_date: string; category: string }[];
};

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function euro(cents: number) {
  return (cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function Pilotage() {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState<PilotageData | null>(null);
  const [treasuryEuro, setTreasuryEuro] = useState("");
  const [treasuryDate, setTreasuryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [alertEuro, setAlertEuro] = useState("");

  const load = useCallback(async () => {
    const [pRes, sRes] = await Promise.all([
      fetch(`/api/admin/pilotage?month=${month}`, { credentials: "same-origin" }),
      fetch("/api/admin/settings/pilotage", { credentials: "same-origin" }),
    ]);
    const pj = await pRes.json();
    const sj = await sRes.json();
    if (!pRes.ok) throw new Error(pj.error);
    setData(pj as PilotageData);
    if (sRes.ok) {
      setTreasuryEuro((sj.treasury_balance_cents / 100).toFixed(2));
      setTreasuryDate(sj.treasury_balance_date ?? treasuryDate);
      setAlertEuro((sj.treasury_alert_cents / 100).toFixed(2));
    }
  }, [month, treasuryDate]);

  useEffect(() => {
    void load().catch(() => toast("Pilotage indisponible", "warn"));
  }, [load, toast]);

  const saveTreasury = async () => {
    const bal = Math.round(Number(treasuryEuro.replace(",", ".")) * 100);
    const alert = Math.round(Number(alertEuro.replace(",", ".")) * 100);
    if (!Number.isFinite(bal) || !Number.isFinite(alert)) return toast("Montants invalides", "warn");
    const res = await fetch("/api/admin/settings/pilotage", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        treasury_balance_cents: bal,
        treasury_balance_date: treasuryDate,
        treasury_alert_cents: alert,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Erreur", "warn");
    toast("Trésorerie enregistrée");
    void load();
  };

  const treasuryHighlights = data?.treasury.series.filter((p, i, arr) => {
    if (i === 0 || i === arr.length - 1) return true;
    const prev = arr[i - 1].balance_cents;
    return p.balance_cents !== prev;
  });

  return (
    <div className="space-y-6">
      <Field label="Mois analysé">
        <input type="month" className="app-input" value={month} onChange={(e) => setMonth(e.target.value)} />
      </Field>

      {data && (
        <>
          <Card title="Point mort">
            <p className="text-[13px] text-encre/70">{data.breakEven.message}</p>
            {data.breakEven.usedThreeMonthFallback && (
              <p className="text-[12px] text-amber-800/80">Marge estimée sur les 3 derniers mois (moins de 10 encaissements).</p>
            )}
            <StatsGrid>
              <Stat label="Encaissé" value={`${euro(data.revenueCents)} €`} />
              <Stat label="Projeté (RDV confirmés)" value={`${euro(data.projectedRevenueCents)} €`} />
              <Stat label="Charges fixes lissées" value={`${euro(data.fixedChargesMonthlyCents)} €`} />
              <Stat label="Coûts variables" value={`${euro(data.variableCostsCents)} €`} />
              {data.breakEven.requiredRevenueCents != null && (
                <Stat label="CA nécessaire" value={`${euro(data.breakEven.requiredRevenueCents)} €`} />
              )}
            </StatsGrid>
            <p className="mt-2 text-[11px] text-encre/50">
              Variables : commissions {euro(data.variableBreakdown.commissions)} € · consommables{" "}
              {euro(data.variableBreakdown.consumables)} € · boutique {euro(data.variableBreakdown.shopCogs)} €
            </p>
          </Card>

          <Card title="Trésorerie (90 jours)">
            <div className="grid gap-2 sm:grid-cols-3">
              <input className="app-input" type="date" value={treasuryDate} onChange={(e) => setTreasuryDate(e.target.value)} />
              <input className="app-input" placeholder="Solde €" value={treasuryEuro} onChange={(e) => setTreasuryEuro(e.target.value)} />
              <input className="app-input" placeholder="Seuil alerte €" value={alertEuro} onChange={(e) => setAlertEuro(e.target.value)} />
            </div>
            <Button className="mt-2" onClick={() => void saveTreasury()}>
              Enregistrer
            </Button>
            <p className="mt-3 text-[13px]">
              Solde de départ : {euro(data.treasury.balanceCents)} € au {data.treasury.startDate}
              {data.treasury.alertCents > 0 && <> · Seuil alerte : {euro(data.treasury.alertCents)} €</>}
            </p>
            {data.treasury.alertDate && (
              <p className="text-[13px] font-medium text-amber-900">Alerte trésorerie dès le {data.treasury.alertDate}</p>
            )}
            {treasuryHighlights && treasuryHighlights.length > 0 && (
              <div className="mt-3 max-h-48 overflow-auto">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="text-encre/55">
                      <th className="py-1 pr-2">Date</th>
                      <th className="py-1">Solde</th>
                    </tr>
                  </thead>
                  <tbody>
                    {treasuryHighlights.map((p) => (
                      <tr key={p.ymd} className={data.treasury.alertDate === p.ymd ? "bg-amber-50/80" : ""}>
                        <td className="py-0.5 pr-2">{p.ymd}</td>
                        <td>{euro(p.balance_cents)} €</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {data.serviceProfitability.length > 0 && (
            <Card title="Rentabilité par prestation">
              <ProfitTable rows={data.serviceProfitability} />
            </Card>
          )}
        </>
      )}

      {data && data.obligations.length > 0 && (
        <Card title="Échéances à venir">
          <ul className="text-[13px]">
            {data.obligations.map((o) => (
              <li key={o.id}>
                {o.due_date} — {o.label}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] text-encre/55">{label}</div>
      <div className="text-[15px] font-medium">{value}</div>
    </div>
  );
}

function StatsGrid({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

function ProfitTable({ rows }: { rows: ServiceProfitRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="mt-2 w-full min-w-[640px] text-left text-[12px]">
        <thead>
          <tr className="text-encre/55">
            <th className="py-1 pr-2">Prestation</th>
            <th className="py-1 pr-2">RDV</th>
            <th className="py-1 pr-2">h</th>
            <th className="py-1 pr-2">CA</th>
            <th className="py-1 pr-2">CA/h</th>
            <th className="py-1 pr-2">Comm.</th>
            <th className="py-1 pr-2">Cons.</th>
            <th className="py-1 pr-2">Marge</th>
            <th className="py-1">Marge/h</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.service_id} className={r.needs_review ? "bg-rose-50/60" : ""}>
              <td className="py-1 pr-2">
                {r.service_name}
                {r.needs_review && <span className="ml-1 text-[10px] text-rose-800">à revoir</span>}
              </td>
              <td className="py-1 pr-2">{r.reservation_count}</td>
              <td className="py-1 pr-2">{r.hours.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</td>
              <td className="py-1 pr-2">{euro(r.revenue_cents)} €</td>
              <td className="py-1 pr-2">{euro(r.revenue_per_hour_cents)} €</td>
              <td className="py-1 pr-2">{euro(r.commission_cents)} €</td>
              <td className="py-1 pr-2">{euro(r.consumables_cents)} €</td>
              <td className="py-1 pr-2">{euro(r.margin_cents)} €</td>
              <td>{euro(r.margin_per_hour_cents)} €</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}