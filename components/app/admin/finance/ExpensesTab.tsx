"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Button, Field } from "../../ui";

type Expense = {
  id: string;
  spent_on: string;
  label: string;
  category: string;
  amount_cents: number;
  supplier: string;
  payment_method: string;
  receipt_path: string | null;
};

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function ExpensesTab() {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [rows, setRows] = useState<Expense[]>([]);
  const [label, setLabel] = useState("");
  const [euro, setEuro] = useState("");
  const [spentOn, setSpentOn] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/expenses?month=${month}`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
    setRows(json.expenses ?? []);
  }, [month]);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger les dépenses", "warn"));
  }, [load, toast]);

  const add = async () => {
    const n = Number(euro.replace(",", "."));
    if (!label.trim() || !Number.isFinite(n) || n <= 0) return toast("Saisie invalide", "warn");
    const res = await fetch("/api/admin/expenses", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        spent_on: spentOn,
        label: label.trim(),
        category: "autres",
        amount_cents: Math.round(n * 100),
        payment_method: "carte",
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Erreur", "warn");
    setLabel("");
    setEuro("");
    toast("Dépense ajoutée");
    await load();
  };

  const uploadReceipt = async (expenseId: string, file: File, replace = false) => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const res = await fetch(`/api/admin/expenses/${expenseId}/receipt`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ extension: ext === "jpeg" ? "jpeg" : ext, replace }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Préparation envoi impossible", "warn");
    const put = await fetch(json.signedUrl, { method: "PUT", headers: { "Content-Type": json.contentType }, body: file });
    if (!put.ok) return toast("Envoi du fichier échoué", "warn");
    const conf = await fetch(`/api/admin/expenses/${expenseId}/receipt/confirm`, {
      method: "POST",
      credentials: "same-origin",
    });
    const cj = await conf.json();
    if (!conf.ok) return toast(cj.error ?? "Confirmation impossible", "warn");
    toast("Justificatif enregistré");
    await load();
  };

  const openReceipt = async (expenseId: string) => {
    const res = await fetch(`/api/admin/expenses/${expenseId}/receipt`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Lecture impossible", "warn");
    window.open(json.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-4">
      <Field label="Mois">
        <input type="month" className="app-input" value={month} onChange={(e) => setMonth(e.target.value)} />
      </Field>

      <div className="rounded-2xl border border-encre/10 p-4">
        <p className="app-label mb-2">Ajout rapide</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <input className="app-input" type="date" value={spentOn} onChange={(e) => setSpentOn(e.target.value)} />
          <input className="app-input" placeholder="Libellé" value={label} onChange={(e) => setLabel(e.target.value)} />
          <input className="app-input" placeholder="Montant €" value={euro} onChange={(e) => setEuro(e.target.value)} />
        </div>
        <Button className="mt-2" onClick={() => void add()}>
          Ajouter
        </Button>
      </div>

      <ul className="divide-y divide-encre/10 text-[13px]">
        {rows.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2 py-3">
            <span className="w-24 tabular-nums">{e.spent_on}</span>
            <span className="min-w-0 flex-1">{e.label}</span>
            <span className="tabular-nums">{(e.amount_cents / 100).toFixed(2)} €</span>
            {!e.receipt_path && (
              <span className="rounded-full bg-bordeaux/10 px-2 py-0.5 text-[11px] text-bordeaux">justificatif manquant</span>
            )}
            {e.receipt_path && (
              <button type="button" className="text-encre/70 underline" onClick={() => void openReceipt(e.id)}>
                Voir
              </button>
            )}
            <label className="cursor-pointer text-bordeaux underline">
              {e.receipt_path ? "Remplacer" : "Photo / PDF"}
              <input
                type="file"
                accept="application/pdf,image/*"
                capture="environment"
                className="hidden"
                onChange={(ev) => {
                  const f = ev.target.files?.[0];
                  if (f) void uploadReceipt(e.id, f, Boolean(e.receipt_path));
                }}
              />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}