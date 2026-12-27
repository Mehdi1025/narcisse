"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtDay } from "@/lib/app/rules";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field } from "../ui";
import ChargesTab from "./finance/ChargesTab";
import CommissionsTab from "./finance/CommissionsTab";
import ExpensesTab from "./finance/ExpensesTab";

type Summary = {
  from: string;
  to: string;
  current: { total: number; byPole: Record<string, number>; byMethod: Record<string, number> };
  previous: { total: number };
  missingPayments: { id: string; start_at: string; service_id: string }[];
};

type FinanceTab = "recettes" | "depenses" | "charges" | "commissions";

export default function AdminFinances() {
  const toast = useToast();
  const [tab, setTab] = useState<FinanceTab>("recettes");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [adjEuro, setAdjEuro] = useState("");
  const [adjMethod, setAdjMethod] = useState<"carte" | "especes" | "autre">("especes");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/finance/summary", { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
    setSummary(json as Summary);
  }, []);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger les finances", "warn"));
  }, [load, toast]);

  const exportCsv = () => {
    if (!summary) return;
    window.location.href = `/api/admin/finance/export?from=${encodeURIComponent(summary.from)}&to=${encodeURIComponent(summary.to)}`;
  };

  const exportComptable = () => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    window.location.href = `/api/admin/finances/export-comptable?month=${month}`;
  };

  const addAdjustment = async () => {
    const n = Number(adjEuro.replace(",", "."));
    if (!Number.isFinite(n) || n === 0) return toast("Montant invalide", "warn");
    const res = await fetch("/api/admin/finance/entries", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount_cents: Math.round(n * 100), payment_method: adjMethod, note: "Ajustement manuel" }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Erreur", "warn");
    setAdjEuro("");
    toast("Ajustement enregistré");
    await load();
  };

  const delta = summary ? summary.current.total - summary.previous.total : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["recettes", "Recettes"],
            ["depenses", "Dépenses"],
            ["charges", "Charges fixes"],
            ["commissions", "Commissions"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rounded-full px-4 py-2 text-[13px] ${tab === id ? "bg-encre text-ivoire" : "bg-voile/80 text-encre/70"}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "depenses" && <ExpensesTab />}
      {tab === "charges" && <ChargesTab />}
      {tab === "commissions" && <CommissionsTab />}

      {tab === "recettes" && !summary && <p className="text-encre/55">Chargement…</p>}

      {tab === "recettes" && summary && (
        <>
      <div className="flex flex-wrap gap-3">
        <Button onClick={exportCsv}>Export CSV (;)</Button>
        <Button variant="soft" onClick={exportComptable}>
          Export comptable du mois
        </Button>
        <p className="text-[14px] text-encre/70 self-center">
          Période : {fmtDay(summary.from)} → {fmtDay(summary.to)}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Total période">
          <p className="text-2xl font-medium">{(summary.current.total / 100).toFixed(2)} €</p>
          <p className="text-[12px] text-encre/55">
            vs période précédente : {delta >= 0 ? "+" : ""}
            {(delta / 100).toFixed(2)} €
          </p>
        </Card>
        <Card title="Par pôle">
          <ul className="text-[13px]">
            {Object.entries(summary.current.byPole).map(([k, v]) => (
              <li key={k}>
                {k} : {(v / 100).toFixed(2)} €
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Par moyen">
          <ul className="text-[13px]">
            {Object.entries(summary.current.byMethod).map(([k, v]) => (
              <li key={k}>
                {k} : {(v / 100).toFixed(2)} €
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {summary.missingPayments.length > 0 && (
        <Card title="Rendez-vous terminés sans encaissement">
          <ul className="text-[13px] text-bordeaux">
            {summary.missingPayments.map((r) => (
              <li key={r.id}>
                {fmtDay(r.start_at)} — {r.id.slice(0, 8)}…
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Ajustement manuel">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Montant (€, peut être négatif)">
            <input className="app-input" value={adjEuro} onChange={(e) => setAdjEuro(e.target.value)} />
          </Field>
          <Field label="Moyen">
            <select className="app-input" value={adjMethod} onChange={(e) => setAdjMethod(e.target.value as typeof adjMethod)}>
              <option value="especes">Espèces</option>
              <option value="carte">Carte</option>
              <option value="autre">Autre</option>
            </select>
          </Field>
        </div>
        <div className="mt-4">
          <Button onClick={() => void addAdjustment()}>Enregistrer</Button>
        </div>
      </Card>
        </>
      )}
    </div>
  );
}