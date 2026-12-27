"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Card } from "../ui";

type Releve = {
  id: string;
  period_month: string;
  status: string;
  total_base_cents: number;
  total_commission_cents: number;
};

export default function MesReleves() {
  const toast = useToast();
  const [rows, setRows] = useState<Releve[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/prestataire/releves", { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
    setRows(json.releves ?? []);
  }, []);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger vos relevés", "warn"));
  }, [load, toast]);

  return (
    <Card title="Mes relevés" eyebrow="Commissions">
      {rows.length === 0 ? (
        <p className="text-[13px] text-encre/55">Aucun relevé validé pour le moment.</p>
      ) : (
        <ul className="divide-y divide-encre/10 text-[13px]">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-3">
              <span className="font-medium">{r.period_month.slice(0, 7)}</span>
              <span className="tabular-nums">{(r.total_commission_cents / 100).toFixed(2)} €</span>
              <span className="text-encre/55">{r.status === "paye" ? "Payé" : "Validé"}</span>
              <a
                className="ml-auto text-bordeaux underline"
                href={`/api/prestataire/releves/${r.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Télécharger PDF
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}