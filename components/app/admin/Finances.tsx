"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtDay } from "@/lib/app/rules";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field } from "../ui";

type Entry = {
  id: string;
  kind: string;
  amount_cents: number;
  payment_method: string;
  reservation_id: string | null;
  note: string;
  recorded_at: string;
};

export default function AdminFinances() {
  const toast = useToast();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [amountEuro, setAmountEuro] = useState("");
  const [method, setMethod] = useState("especes");
  const [reservationId, setReservationId] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/finance/entries", { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
    setEntries(json.entries ?? []);
  }, []);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger les encaissements", "warn"));
  }, [load, toast]);

  const total = entries.reduce((s, e) => s + e.amount_cents, 0);

  const add = async () => {
    const n = Number(amountEuro.replace(",", "."));
    if (!Number.isFinite(n) || n === 0) return toast("Montant invalide", "warn");
    const res = await fetch("/api/admin/finance/entries", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "salon_encaissement",
        amount_cents: Math.round(n * 100),
        payment_method: method,
        reservation_id: reservationId.trim() || null,
        note: note.trim(),
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Enregistrement impossible", "warn");
    setAmountEuro("");
    setNote("");
    setReservationId("");
    toast("Encaissement enregistré");
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[14px] text-encre/70">
          Total affiché : <strong>{(total / 100).toFixed(2)} €</strong> ({entries.length} lignes)
        </p>
        <a href="/api/admin/finance/export" className="app-input inline-flex px-4 py-2 text-[13px] hover:bg-encre/5">
          Export CSV
        </a>
      </div>

      <Card title="Nouvel encaissement">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Montant (€)">
            <input className="app-input" value={amountEuro} onChange={(e) => setAmountEuro(e.target.value)} />
          </Field>
          <Field label="Moyen de paiement">
            <select className="app-input" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="especes">Espèces</option>
              <option value="carte">Carte</option>
              <option value="cheque">Chèque</option>
              <option value="virement">Virement</option>
            </select>
          </Field>
          <Field label="ID réservation (optionnel)">
            <input className="app-input" value={reservationId} onChange={(e) => setReservationId(e.target.value)} placeholder="UUID" />
          </Field>
          <Field label="Note">
            <input className="app-input" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <div className="mt-4 flex justify-end">
          <Button onClick={() => void add()}>Enregistrer</Button>
        </div>
      </Card>

      <Card title="Journal">
        <ul className="divide-y divide-encre/8 text-[13px]">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-2 py-3">
              <span>
                {fmtDay(e.recorded_at)} · {e.kind} · {e.payment_method}
                {e.reservation_id ? ` · RDV ${e.reservation_id.slice(0, 8)}…` : ""}
              </span>
              <span className="font-medium">{(e.amount_cents / 100).toFixed(2)} €</span>
            </li>
          ))}
          {entries.length === 0 && <li className="py-4 text-encre/50">Aucun encaissement.</li>}
        </ul>
      </Card>
    </div>
  );
}