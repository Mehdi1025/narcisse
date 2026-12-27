"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtDay, fmtTime } from "@/lib/app/rules";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field, Modal, cx } from "../ui";

const DOW = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

type ServiceRow = {
  id: string;
  name: string;
  pole: string;
  duration_minutes: number;
  price_cents: number | null;
  active: boolean;
  bookable_online: boolean;
  description: string;
  sort_order: number;
};

type HourRow = { dow: number; open_time: string | null; close_time: string | null; closed: boolean };

type ClosureRow = { id: string; start_at: string; end_at: string; reason: string };

type Impacted = {
  id: string;
  start_at: string;
  client_name: string;
  status: string;
};

export default function AdminSettings() {
  const toast = useToast();
  const [tab, setTab] = useState<"services" | "hours" | "closures" | "rules">("services");
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [hours, setHours] = useState<HourRow[]>([]);
  const [closures, setClosures] = useState<ClosureRow[]>([]);
  const [rules, setRules] = useState({ minLeadMinutes: 30, horizonDays: 90, cancelMinHours: 24 });
  const [editSvc, setEditSvc] = useState<ServiceRow | null>(null);
  const [closureModal, setClosureModal] = useState(false);
  const [closureStart, setClosureStart] = useState("");
  const [closureEnd, setClosureEnd] = useState("");
  const [closureReason, setClosureReason] = useState("");
  const [closureReassign, setClosureReassign] = useState(true);
  const [preview, setPreview] = useState<Impacted[]>([]);

  const loadAll = useCallback(async () => {
    const [svc, h, c, r] = await Promise.all([
      fetch("/api/admin/settings/services", { credentials: "same-origin" }).then((x) => x.json()),
      fetch("/api/admin/settings/opening-hours", { credentials: "same-origin" }).then((x) => x.json()),
      fetch("/api/admin/settings/closures", { credentials: "same-origin" }).then((x) => x.json()),
      fetch("/api/admin/settings/reservation", { credentials: "same-origin" }).then((x) => x.json()),
    ]);
    setServices(svc.services ?? []);
    setHours(h.hours ?? []);
    setClosures(c.closures ?? []);
    setRules({
      minLeadMinutes: r.minLeadMinutes ?? 30,
      horizonDays: r.horizonDays ?? 90,
      cancelMinHours: r.cancelMinHours ?? 24,
    });
  }, []);

  useEffect(() => {
    void loadAll().catch(() => toast("Chargement des paramètres impossible", "warn"));
  }, [loadAll, toast]);

  const saveHours = async () => {
    const res = await fetch("/api/admin/settings/opening-hours", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Enregistrement impossible", "warn");
    setHours(json.hours);
    toast("Horaires enregistrés");
  };

  const saveRules = async () => {
    const res = await fetch("/api/admin/settings/reservation", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rules),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Enregistrement impossible", "warn");
    setRules({
      minLeadMinutes: json.minLeadMinutes,
      horizonDays: json.horizonDays,
      cancelMinHours: json.cancelMinHours,
    });
    toast("Réglages enregistrés");
  };

  const loadPreview = async () => {
    if (!closureStart || !closureEnd) return;
    const q = new URLSearchParams({ startAt: new Date(closureStart).toISOString(), endAt: new Date(closureEnd).toISOString() });
    const res = await fetch(`/api/admin/settings/closures/preview?${q}`, { credentials: "same-origin" });
    const json = await res.json();
    setPreview(json.reservations ?? []);
  };

  const addClosure = async () => {
    const res = await fetch("/api/admin/settings/closures", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startAt: new Date(closureStart).toISOString(),
        endAt: new Date(closureEnd).toISOString(),
        reason: closureReason,
        reassign: closureReassign,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Fermeture impossible", "warn");
    toast(
      json.reassign?.toAssign?.length
        ? `Fermeture enregistrée — ${json.reassign.toAssign.length} RDV à affecter`
        : "Fermeture enregistrée",
    );
    setClosureModal(false);
    setClosureStart("");
    setClosureEnd("");
    setClosureReason("");
    setPreview([]);
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["services", "Prestations"],
            ["hours", "Horaires"],
            ["closures", "Fermetures"],
            ["rules", "Réservation en ligne"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cx(
              "rounded-full border px-4 py-2 text-[13px]",
              tab === id ? "border-encre bg-encre text-ivoire" : "border-encre/15 hover:border-encre/40",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "services" && (
        <Card title="Prestations">
          <ul className="divide-y divide-encre/8">
            {services.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3 text-[13.5px]">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.name}</p>
                  <p className="text-encre/55">
                    {s.duration_minutes} min · {s.pole}
                    {!s.active && " · inactive"}
                    {!s.bookable_online && " · hors ligne"}
                  </p>
                </div>
                <p className="text-encre/70">{s.price_cents != null ? `${(s.price_cents / 100).toFixed(2)} €` : "Sur devis"}</p>
                <Button variant="ghost" onClick={() => setEditSvc(s)}>
                  Modifier
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tab === "hours" && (
        <Card title="Horaires d'ouverture du salon">
          <div className="space-y-2">
            {hours
              .slice()
              .sort((a, b) => a.dow - b.dow)
              .map((h) => (
                <div key={h.dow} className="grid grid-cols-[120px_1fr_1fr_auto] items-center gap-2 text-[13px]">
                  <span>{DOW[h.dow]}</span>
                  <input
                    type="time"
                    className="app-input"
                    disabled={h.closed}
                    value={h.open_time?.slice(0, 5) ?? "09:00"}
                    onChange={(e) =>
                      setHours((prev) => prev.map((x) => (x.dow === h.dow ? { ...x, open_time: e.target.value } : x)))
                    }
                  />
                  <input
                    type="time"
                    className="app-input"
                    disabled={h.closed}
                    value={h.close_time?.slice(0, 5) ?? "19:00"}
                    onChange={(e) =>
                      setHours((prev) => prev.map((x) => (x.dow === h.dow ? { ...x, close_time: e.target.value } : x)))
                    }
                  />
                  <label className="flex items-center gap-2 text-encre/60">
                    <input
                      type="checkbox"
                      checked={h.closed}
                      onChange={(e) =>
                        setHours((prev) =>
                          prev.map((x) =>
                            x.dow === h.dow ? { ...x, closed: e.target.checked, open_time: null, close_time: null } : x,
                          ),
                        )
                      }
                    />
                    Fermé
                  </label>
                </div>
              ))}
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={() => void saveHours()}>Enregistrer</Button>
          </div>
        </Card>
      )}

      {tab === "closures" && (
        <Card title="Fermetures exceptionnelles">
          <Button className="mb-4" onClick={() => setClosureModal(true)}>
            Planifier une fermeture
          </Button>
          <ul className="space-y-2 text-[13px]">
            {closures.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-encre/10 px-3 py-2">
                <span>
                  {fmtDay(c.start_at)} {fmtTime(c.start_at)} → {fmtDay(c.end_at)} {fmtTime(c.end_at)}
                  {c.reason ? ` — ${c.reason}` : ""}
                </span>
                <Button
                  variant="ghost"
                  onClick={async () => {
                    const res = await fetch(`/api/admin/settings/closures?id=${c.id}`, { method: "DELETE", credentials: "same-origin" });
                    if (!res.ok) return toast("Suppression impossible", "warn");
                    toast("Fermeture supprimée");
                    await loadAll();
                  }}
                >
                  Supprimer
                </Button>
              </li>
            ))}
            {closures.length === 0 && <p className="text-encre/50">Aucune fermeture à venir.</p>}
          </ul>
        </Card>
      )}

      {tab === "rules" && (
        <Card title="Réservation en ligne">
          <div className="grid max-w-md gap-4">
            <Field label="Délai minimum avant le RDV (minutes)">
              <input
                type="number"
                className="app-input"
                value={rules.minLeadMinutes}
                onChange={(e) => setRules((r) => ({ ...r, minLeadMinutes: Number(e.target.value) }))}
              />
            </Field>
            <Field label="Horizon (jours)">
              <input
                type="number"
                className="app-input"
                value={rules.horizonDays}
                onChange={(e) => setRules((r) => ({ ...r, horizonDays: Number(e.target.value) }))}
              />
            </Field>
            <Field label="Annulation cliente (heures avant le RDV)">
              <input
                type="number"
                className="app-input"
                value={rules.cancelMinHours}
                onChange={(e) => setRules((r) => ({ ...r, cancelMinHours: Number(e.target.value) }))}
              />
            </Field>
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={() => void saveRules()}>Enregistrer</Button>
          </div>
        </Card>
      )}

      {editSvc && (
        <ServiceEditModal
          service={editSvc}
          onClose={() => setEditSvc(null)}
          onSaved={async () => {
            setEditSvc(null);
            await loadAll();
            toast("Prestation mise à jour");
          }}
        />
      )}

      <Modal open={closureModal} onClose={() => setClosureModal(false)} title="Nouvelle fermeture">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Début">
              <input type="datetime-local" className="app-input" value={closureStart} onChange={(e) => setClosureStart(e.target.value)} />
            </Field>
            <Field label="Fin">
              <input type="datetime-local" className="app-input" value={closureEnd} onChange={(e) => setClosureEnd(e.target.value)} />
            </Field>
          </div>
          <Field label="Motif">
            <input className="app-input" value={closureReason} onChange={(e) => setClosureReason(e.target.value)} placeholder="Congés, travaux…" />
          </Field>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={closureReassign} onChange={(e) => setClosureReassign(e.target.checked)} />
            Tenter de réaffecter les RDV concernés avant la fermeture
          </label>
          <Button variant="ghost" onClick={() => void loadPreview()}>
            Prévisualiser les RDV impactés
          </Button>
          {preview.length > 0 && (
            <ul className="max-h-40 overflow-auto rounded-xl bg-voile/80 p-3 text-[12.5px]">
              {preview.map((r) => (
                <li key={r.id}>
                  {fmtDay(r.start_at)} {fmtTime(r.start_at)} · {r.client_name} ({r.status})
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setClosureModal(false)}>
              Annuler
            </Button>
            <Button onClick={() => void addClosure()}>Enregistrer la fermeture</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function ServiceEditModal({
  service,
  onClose,
  onSaved,
}: {
  service: ServiceRow;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [form, setForm] = useState({
    priceEuro: service.price_cents != null ? String(service.price_cents / 100) : "",
    active: service.active,
    bookable_online: service.bookable_online,
    description: service.description,
    duration_minutes: service.duration_minutes,
    sort_order: service.sort_order,
  });

  const save = async () => {
    const price = form.priceEuro.trim();
    const price_cents = price ? Math.round(Number(price.replace(",", ".")) * 100) : null;
    if (price && (!Number.isFinite(price_cents) || price_cents! < 0)) {
      return toast("Tarif invalide", "warn");
    }
    const res = await fetch(`/api/admin/settings/services/${service.id}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        price_cents,
        active: form.active,
        bookable_online: form.bookable_online,
        description: form.description,
        duration_minutes: form.duration_minutes,
        sort_order: form.sort_order,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Erreur", "warn");
    await onSaved();
  };

  return (
    <Modal open onClose={onClose} title={service.name}>
      <div className="space-y-4">
        <Field label="Tarif (€, vide = sur devis)">
          <input className="app-input" value={form.priceEuro} onChange={(e) => setForm((f) => ({ ...f, priceEuro: e.target.value }))} />
        </Field>
        <Field label="Durée (min)">
          <input
            type="number"
            className="app-input"
            value={form.duration_minutes}
            onChange={(e) => setForm((f) => ({ ...f, duration_minutes: Number(e.target.value) }))}
          />
        </Field>
        <Field label="Description">
          <textarea className="app-input min-h-[80px]" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        </Field>
        <Field label="Ordre d'affichage">
          <input type="number" className="app-input" value={form.sort_order} onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value) }))} />
        </Field>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
          Prestation active
        </label>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={form.bookable_online} onChange={(e) => setForm((f) => ({ ...f, bookable_online: e.target.checked }))} />
          Réservable en ligne
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={() => void save()}>Enregistrer</Button>
        </div>
      </div>
    </Modal>
  );
}