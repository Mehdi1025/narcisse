"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import {
  EXPENSE_CATEGORY_LABELS,
  RECURRING_FREQUENCY_LABELS,
  type expenseCategorySchema,
  type recurringFrequencySchema,
} from "@/lib/admin/schemas/expenses";
import { isRecurringChargeDueMonth } from "@/lib/pilotage/recurringDueMonth";
import { Button, Field } from "../../ui";
import type { z } from "zod";

type Charge = {
  id: string;
  label: string;
  category: z.infer<typeof expenseCategorySchema>;
  amount_cents: number;
  frequency: z.infer<typeof recurringFrequencySchema>;
  due_day: number;
  start_date: string;
  end_date: string | null;
  active: boolean;
};

type Expense = { recurring_charge_id: string | null; spent_on: string };

const emptyForm = () => ({
  label: "",
  category: "autres" as z.infer<typeof expenseCategorySchema>,
  euro: "",
  frequency: "mensuelle" as z.infer<typeof recurringFrequencySchema>,
  due_day: "5",
  start_date: new Date().toISOString().slice(0, 10),
  end_date: "",
  active: true,
});

function currentMonthDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export default function ChargesTab() {
  const toast = useToast();
  const [charges, setCharges] = useState<Charge[]>([]);
  const [pointed, setPointed] = useState<Set<string>>(new Set());
  const [showInactive, setShowInactive] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const monthDate = currentMonthDate();
  const monthStart = new Date(Date.UTC(Number(monthDate.slice(0, 4)), Number(monthDate.slice(5, 7)) - 1, 1));

  const load = useCallback(async () => {
    const q = showInactive ? "?active=0" : "";
    const [cRes, eRes] = await Promise.all([
      fetch(`/api/admin/charges${q}`, { credentials: "same-origin" }),
      fetch(`/api/admin/expenses?month=${monthDate.slice(0, 7)}`, { credentials: "same-origin" }),
    ]);
    const cj = await cRes.json();
    const ej = await eRes.json();
    if (!cRes.ok) throw new Error(cj.error);
    setCharges(cj.charges ?? []);
    const ids = new Set<string>();
    for (const e of (ej.expenses ?? []) as Expense[]) {
      if (e.recurring_charge_id) ids.add(e.recurring_charge_id);
    }
    setPointed(ids);
  }, [monthDate, showInactive]);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger les charges fixes", "warn"));
  }, [load, toast]);

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm());
  };

  const startEdit = (c: Charge) => {
    setEditingId(c.id);
    setForm({
      label: c.label,
      category: c.category,
      euro: (c.amount_cents / 100).toFixed(2),
      frequency: c.frequency,
      due_day: String(c.due_day),
      start_date: c.start_date,
      end_date: c.end_date ?? "",
      active: c.active,
    });
  };

  const save = async () => {
    const n = Number(form.euro.replace(",", "."));
    const due = Number(form.due_day);
    if (!form.label.trim() || !Number.isFinite(n) || n <= 0 || !Number.isInteger(due) || due < 1 || due > 28) {
      return toast("Saisie invalide", "warn");
    }
    const body = {
      label: form.label.trim(),
      category: form.category,
      amount_cents: Math.round(n * 100),
      frequency: form.frequency,
      due_day: due,
      start_date: form.start_date,
      end_date: form.end_date.trim() ? form.end_date : null,
      active: form.active,
    };
    const res = await fetch(editingId ? `/api/admin/charges/${editingId}` : "/api/admin/charges", {
      method: editingId ? "PATCH" : "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Enregistrement impossible", "warn");
    toast(editingId ? "Charge mise à jour" : "Charge ajoutée");
    resetForm();
    await load();
  };

  const pointer = async (id: string) => {
    const res = await fetch(`/api/admin/charges/${id}/pointer`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month: monthDate }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Pointage impossible", "warn");
    toast("Charge pointée");
    await load();
  };

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-encre/65">Mois en cours : {monthDate.slice(0, 7)}</p>

      <div className="rounded-2xl border border-encre/10 p-4">
        <p className="app-label mb-2">{editingId ? "Modifier la charge" : "Nouvelle charge fixe"}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className="app-input sm:col-span-2"
            placeholder="Libellé"
            value={form.label}
            onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
          />
          <select
            className="app-input"
            value={form.category}
            onChange={(e) =>
              setForm((f) => ({ ...f, category: e.target.value as z.infer<typeof expenseCategorySchema> }))
            }
          >
            {(Object.keys(EXPENSE_CATEGORY_LABELS) as z.infer<typeof expenseCategorySchema>[]).map((k) => (
              <option key={k} value={k}>
                {EXPENSE_CATEGORY_LABELS[k]}
              </option>
            ))}
          </select>
          <input
            className="app-input"
            placeholder="Montant €"
            value={form.euro}
            onChange={(e) => setForm((f) => ({ ...f, euro: e.target.value }))}
          />
          <select
            className="app-input"
            value={form.frequency}
            onChange={(e) =>
              setForm((f) => ({ ...f, frequency: e.target.value as z.infer<typeof recurringFrequencySchema> }))
            }
          >
            {(Object.keys(RECURRING_FREQUENCY_LABELS) as z.infer<typeof recurringFrequencySchema>[]).map((k) => (
              <option key={k} value={k}>
                {RECURRING_FREQUENCY_LABELS[k]}
              </option>
            ))}
          </select>
          <Field label="Jour d'échéance (1–28)">
            <input
              className="app-input"
              type="number"
              min={1}
              max={28}
              value={form.due_day}
              onChange={(e) => setForm((f) => ({ ...f, due_day: e.target.value }))}
            />
          </Field>
          <input
            className="app-input"
            type="date"
            value={form.start_date}
            onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
          />
          <input
            className="app-input"
            type="date"
            placeholder="Fin (optionnel)"
            value={form.end_date}
            onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))}
          />
          <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
            Active
          </label>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={() => void save()}>{editingId ? "Enregistrer" : "Ajouter"}</Button>
          {editingId && (
            <Button variant="ghost" onClick={resetForm}>
              Annuler
            </Button>
          )}
        </div>
      </div>

      <label className="flex items-center gap-2 text-[13px] text-encre/70">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
        Afficher les charges inactives
      </label>

      <ul className="divide-y divide-encre/10 text-[13px]">
        {charges.map((c) => {
          const start = new Date(c.start_date + "T12:00:00Z");
          const due = isRecurringChargeDueMonth(c.frequency, start, monthStart);
          const isPointed = pointed.has(c.id);
          let status = "hors échéance";
          if (due) status = isPointed ? "pointée" : "à pointer";
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-0 flex-1 font-medium">
                {c.label}
                {!c.active && <span className="ml-1 text-encre/45">(inactive)</span>}
              </span>
              <span className="tabular-nums">{(c.amount_cents / 100).toFixed(2)} €</span>
              <span className="text-encre/55">{RECURRING_FREQUENCY_LABELS[c.frequency]}</span>
              <span className={status === "à pointer" ? "text-bordeaux" : "text-encre/55"}>{status}</span>
              {status === "à pointer" && c.active && (
                <Button size="sm" onClick={() => void pointer(c.id)}>
                  Pointer
                </Button>
              )}
              <button type="button" className="text-bordeaux underline" onClick={() => startEdit(c)}>
                Modifier
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}