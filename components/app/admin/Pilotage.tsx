"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field } from "../ui";

type PilotageData = {
  month: string;
  breakEven: { marginRate: number | null; requiredRevenueCents: number | null; covered: boolean; message: string };
  fixedChargesMonthlyCents: number;
  revenueCents: number;
  obligations: { id: string; label: string; due_date: string; category: string }[];
};

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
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
  };

  return (
    <div className="space-y-6">
      <Field label="Mois analysé">
        <input type="month" className="app-input" value={month} onChange={(e) => setMonth(e.target.value)} />
      </Field>

      {data && (
        <Card title="Point mort (estimation)">
          <p className="text-[13px] text-encre/70">{data.breakEven.message}</p>
          <p className="mt-2 text-2xl font-medium">{(data.revenueCents / 100).toFixed(2)} € encaissés</p>
          <p className="text-[12px] text-encre/55">
            Charges fixes lissées : {(data.fixedChargesMonthlyCents / 100).toFixed(2)} € / mois
            {data.breakEven.requiredRevenueCents != null && (
              <> · Objectif : {(data.breakEven.requiredRevenueCents / 100).toFixed(2)} €</>
            )}
          </p>
        </Card>
      )}

      <Card title="Trésorerie (saisie)">
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="app-input" type="date" value={treasuryDate} onChange={(e) => setTreasuryDate(e.target.value)} />
          <input className="app-input" placeholder="Solde €" value={treasuryEuro} onChange={(e) => setTreasuryEuro(e.target.value)} />
          <input className="app-input" placeholder="Seuil alerte €" value={alertEuro} onChange={(e) => setAlertEuro(e.target.value)} />
        </div>
        <Button className="mt-2" onClick={() => void saveTreasury()}>
          Enregistrer
        </Button>
      </Card>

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