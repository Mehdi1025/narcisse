"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Button, Field, Modal } from "../../ui";

type Statement = {
  id: string;
  status: string;
  total_base_cents: number;
  total_commission_cents: number;
};

type Row = {
  worker_id: string;
  worker_name: string;
  commission_rate: number | null;
  statement: Statement | null;
};

type Line = {
  performed_at: string;
  service_name: string;
  base_cents: number;
  rate: number;
  commission_cents: number;
};

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const STATUS_LABEL: Record<string, string> = {
  brouillon: "Brouillon",
  valide: "Validé",
  paye: "Payé",
};

export default function CommissionsTab() {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [rows, setRows] = useState<Row[]>([]);
  const [detail, setDetail] = useState<{ id: string; title: string; lines: Line[] } | null>(null);
  const [payRef, setPayRef] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/statements?month=${month}`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
    setRows(json.rows ?? []);
  }, [month]);

  useEffect(() => {
    void load().catch(() => toast("Impossible de charger les commissions", "warn"));
  }, [load, toast]);

  const build = async (workerId: string) => {
    const res = await fetch("/api/admin/statements/build", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ worker_id: workerId, month }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Génération impossible", "warn");
    toast("Relevé mis à jour");
    await load();
  };

  const openDetail = async (statementId: string, title: string) => {
    const res = await fetch(`/api/admin/statements/${statementId}`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Détail impossible", "warn");
    setDetail({ id: statementId, title, lines: json.lines ?? [] });
  };

  const validate = async (id: string) => {
    const res = await fetch(`/api/admin/statements/${id}/validate`, { method: "POST", credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Validation impossible", "warn");
    toast("Relevé validé");
    setDetail(null);
    await load();
  };

  const pay = async (id: string) => {
    const res = await fetch(`/api/admin/statements/${id}/pay`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payment_reference: payRef.trim() || undefined }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Paiement impossible", "warn");
    toast("Relevé marqué payé — dépense créée");
    setPayRef("");
    setDetail(null);
    await load();
  };

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-encre/65">
        Les ajustements négatifs sur un RDV terminé (remboursement après coup) sont comptés dans le relevé du mois où
        ils sont enregistrés, sans modifier un relevé déjà validé ou payé.
      </p>

      <Field label="Mois">
        <input type="month" className="app-input" value={month} onChange={(e) => setMonth(e.target.value)} />
      </Field>

      <ul className="divide-y divide-encre/10 text-[13px]">
        {rows.map((r) => {
          const st = r.statement;
          return (
            <li key={r.worker_id} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-[120px] flex-1 font-medium">{r.worker_name}</span>
              <span className="text-encre/55">{r.commission_rate != null ? `${r.commission_rate} %` : "taux ?"}</span>
              {st ? (
                <>
                  <span className="tabular-nums">{(st.total_commission_cents / 100).toFixed(2)} €</span>
                  <span className="text-encre/55">{STATUS_LABEL[st.status] ?? st.status}</span>
                  {st.status === "brouillon" && (
                    <Button size="sm" variant="soft" onClick={() => void build(r.worker_id)}>
                      Régénérer
                    </Button>
                  )}
                  {st.status === "brouillon" && (
                    <Button size="sm" onClick={() => void openDetail(st.id, r.worker_name)}>
                      Détail
                    </Button>
                  )}
                  {st.status !== "brouillon" && (
                    <Button size="sm" variant="soft" onClick={() => void openDetail(st.id, r.worker_name)}>
                      Détail
                    </Button>
                  )}
                  {st.status === "brouillon" && (
                    <Button size="sm" onClick={() => void validate(st.id)}>
                      Valider
                    </Button>
                  )}
                  {st.status === "valide" && (
                    <Button size="sm" onClick={() => void pay(st.id)}>
                      Marquer payé
                    </Button>
                  )}
                  <a
                    className="text-bordeaux underline"
                    href={`/api/admin/statements/${st.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    PDF
                  </a>
                </>
              ) : (
                <Button size="sm" onClick={() => void build(r.worker_id)}>
                  Générer
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {detail && (
        <Modal open title={`Relevé — ${detail.title}`} onClose={() => setDetail(null)}>
          <ul className="max-h-64 space-y-2 overflow-y-auto text-[13px]">
            {detail.lines.map((l, i) => (
              <li key={i} className="flex flex-wrap gap-2 border-b border-encre/10 pb-2">
                <span className="w-24">{l.performed_at.slice(0, 10)}</span>
                <span className="flex-1">{l.service_name}</span>
                <span className="tabular-nums">{(l.base_cents / 100).toFixed(2)} €</span>
                <span>{Number(l.rate).toFixed(0)} %</span>
                <span className="tabular-nums">{(l.commission_cents / 100).toFixed(2)} €</span>
              </li>
            ))}
          </ul>
          {rows.find((r) => r.statement?.id === detail.id)?.statement?.status === "valide" && (
            <div className="mt-4 space-y-2">
              <Field label="Référence virement (optionnel)">
                <input className="app-input" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
              </Field>
              <Button onClick={() => void pay(detail.id)}>Confirmer le paiement</Button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}