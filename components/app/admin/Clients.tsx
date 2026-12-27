"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtDay, fmtTime } from "@/lib/app/rules";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field, Modal, cx } from "../ui";

type ClientRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  marketing_consent: boolean;
  anonymized_at: string | null;
  created_at: string;
};

type ClientDetail = ClientRow & { notes: string; updated_at: string };

type ReservationRow = {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  service_id: string;
};

export default function AdminClients() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [list, setList] = useState<ClientRow[]>([]);
  const [detail, setDetail] = useState<ClientDetail | null>(null);
  const [reservations, setReservations] = useState<ReservationRow[]>([]);
  const [mergeTarget, setMergeTarget] = useState<string>("");
  const [mergeOpen, setMergeOpen] = useState(false);

  const search = useCallback(async () => {
    const params = q.trim().length >= 2 ? `?q=${encodeURIComponent(q.trim())}` : "";
    const res = await fetch(`/api/admin/clients${params}`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Recherche impossible");
    setList(json.clients ?? []);
  }, [q]);

  useEffect(() => {
    void search().catch(() => toast("Impossible de charger les clientes", "warn"));
  }, [search, toast]);

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/admin/clients/${id}`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Fiche introuvable", "warn");
    setDetail(json.client);
    setReservations(json.reservations ?? []);
  };

  const saveDetail = async () => {
    if (!detail) return;
    const res = await fetch(`/api/admin/clients/${detail.id}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: detail.name,
        phone: detail.phone,
        email: detail.email,
        notes: detail.notes,
        marketing_consent: detail.marketing_consent,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Enregistrement impossible", "warn");
    setDetail(json.client);
    toast("Fiche mise à jour");
    await search();
  };

  const anonymize = async () => {
    if (!detail || !confirm("Anonymiser définitivement cette fiche ?")) return;
    const res = await fetch(`/api/admin/clients/${detail.id}/anonymize`, { method: "POST", credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Anonymisation refusée", "warn");
    toast("Cliente anonymisée");
    setDetail(null);
    await search();
  };

  const doMerge = async () => {
    if (!detail || !mergeTarget) return;
    const res = await fetch("/api/admin/clients/merge", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceId: mergeTarget, intoId: detail.id }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Fusion impossible", "warn");
    toast("Fiches fusionnées");
    setMergeOpen(false);
    setMergeTarget("");
    await openDetail(detail.id);
    await search();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Rechercher (nom, tél., e-mail)">
          <input className="app-input min-w-[240px]" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} />
        </Field>
        <Button onClick={() => void search()}>Rechercher</Button>
        <a href="/api/admin/clients/export" className="app-input inline-flex items-center px-4 py-2 text-[13px] hover:bg-encre/5">
          Export CSV
        </a>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Clientes">
          <ul className="divide-y divide-encre/8 text-[13px]">
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" className="flex w-full items-start gap-2 py-3 text-left hover:bg-voile/50" onClick={() => void openDetail(c.id)}>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{c.name}</span>
                    <span className="block text-encre/55">
                      {c.phone}
                      {c.email ? ` · ${c.email}` : ""}
                    </span>
                  </span>
                  {c.anonymized_at && <span className="rounded-full bg-encre/10 px-2 py-0.5 text-[11px]">Anonymisée</span>}
                </button>
              </li>
            ))}
            {list.length === 0 && <p className="py-4 text-encre/50">Aucun résultat.</p>}
          </ul>
        </Card>

        {detail && (
          <Card title="Fiche cliente">
            <div className="space-y-3 text-[13px]">
              <Field label="Nom">
                <input className="app-input" value={detail.name} disabled={!!detail.anonymized_at} onChange={(e) => setDetail({ ...detail, name: e.target.value })} />
              </Field>
              <Field label="Téléphone">
                <input className="app-input" value={detail.phone} disabled={!!detail.anonymized_at} onChange={(e) => setDetail({ ...detail, phone: e.target.value })} />
              </Field>
              <Field label="E-mail">
                <input className="app-input" value={detail.email ?? ""} disabled={!!detail.anonymized_at} onChange={(e) => setDetail({ ...detail, email: e.target.value || null })} />
              </Field>
              <Field label="Notes internes">
                <textarea className="app-input min-h-[72px]" value={detail.notes ?? ""} disabled={!!detail.anonymized_at} onChange={(e) => setDetail({ ...detail, notes: e.target.value })} />
              </Field>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={detail.marketing_consent} disabled={!!detail.anonymized_at} onChange={(e) => setDetail({ ...detail, marketing_consent: e.target.checked })} />
                Consentement marketing
              </label>
              <div className="flex flex-wrap gap-2 pt-2">
                {!detail.anonymized_at && (
                  <>
                    <Button onClick={() => void saveDetail()}>Enregistrer</Button>
                    <Button variant="ghost" onClick={() => setMergeOpen(true)}>
                      Fusionner une autre fiche
                    </Button>
                    <Button variant="ghost" onClick={() => void anonymize()}>
                      Anonymiser
                    </Button>
                  </>
                )}
                <Button variant="ghost" onClick={() => setDetail(null)}>
                  Fermer
                </Button>
              </div>
              <div className="border-t border-encre/10 pt-4">
                <p className="app-label mb-2">Derniers rendez-vous</p>
                <ul className="space-y-1 text-[12.5px] text-encre/70">
                  {reservations.map((r) => (
                    <li key={r.id}>
                      {fmtDay(r.start_at)} {fmtTime(r.start_at)} · {r.status}
                    </li>
                  ))}
                  {reservations.length === 0 && <li>Aucun rendez-vous</li>}
                </ul>
              </div>
            </div>
          </Card>
        )}
      </div>

      <Modal open={mergeOpen} onClose={() => setMergeOpen(false)} title="Fusionner vers cette fiche">
        <p className="mb-3 text-[13px] text-encre/65">La fiche source sera supprimée ; ses rendez-vous sont rattachés à {detail?.name}.</p>
        <Field label="ID de la fiche source">
          <input className="app-input" value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)} placeholder="UUID" />
        </Field>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setMergeOpen(false)}>
            Annuler
          </Button>
          <Button onClick={() => void doMerge()}>Fusionner</Button>
        </div>
      </Modal>
    </div>
  );
}