"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { isRecurringChargeDueMonth } from "@/lib/pilotage/recurringDueMonth";
import { Button, Field } from "../../ui";

type Charge = {
  id: string;
  label: string;
  amount_cents: number;
  frequency: "mensuelle" | "trimestrielle" | "annuelle";
  due_day: number;
  start_date: string;
  active: boolean;
};

type Expense = { recurring_charge_id: string | null; spent_on: string };

function currentMonthDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export default function ChargesTab() {
  const toast = useToast();
  const [charges, setCharges] = useState<Charge[]>([]);
  const [pointed, setPointed] = useState<Set<string>>(new Set());
  const monthDate = currentMonthDate();
  const monthStart = new Date(Date.UTC(Number(monthDate.slice(0, 4)), Number(monthDate.slice(5, 7)) - 1, 1));

  const load = useCallback(async () => {
    const [cRes, eRes] = await Promise.all([
      fetch("/api/admin/charges", { credentials: "same-origin" }),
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
  }, [monthDate]);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger les charges fixes", "warn"));
  }, [load, toast]);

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
      <ul className="divide-y divide-encre/10 text-[13px]">
        {charges.map((c) => {
          const start = new Date(c.start_date + "T12:00:00Z");
          const due = isRecurringChargeDueMonth(c.frequency, start, monthStart);
          const isPointed = pointed.has(c.id);
          let status = "hors échéance";
          if (due) status = isPointed ? "pointée" : "à pointer";
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-0 flex-1 font-medium">{c.label}</span>
              <span className="tabular-nums">{(c.amount_cents / 100).toFixed(2)} €</span>
              <span className="text-encre/55">{c.frequency}</span>
              <span className={status === "à pointer" ? "text-bordeaux" : "text-encre/55"}>{status}</span>
              {status === "à pointer" && (
                <Button size="sm" onClick={() => void pointer(c.id)}>
                  Pointer
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}