"use client";

import { useCallback, useEffect, useState } from "react";
import type { WorkshopRegistrationRow, WorkshopRow, WorkshopStatus } from "@/lib/workshops/types";
import { useToast } from "@/lib/app/store";
import { Button, Card, Empty, Modal, cx } from "../ui";

const STATUS: Record<WorkshopStatus, string> = {
  draft: "Brouillon",
  pending: "À valider",
  published: "En ligne",
  rejected: "Refusé",
  cancelled: "Annulé",
};

export default function AdminWorkshops() {
  const toast = useToast();
  const [list, setList] = useState<WorkshopRow[]>([]);
  const [filter, setFilter] = useState<"pending" | "published" | "all">("pending");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<WorkshopRow | null>(null);
  const [regs, setRegs] = useState<WorkshopRegistrationRow[]>([]);
  const [note, setNote] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    starts_at: "",
    ends_at: "",
    capacity: 12,
    location: "Narcisse",
    proposed_by: "",
    status: "pending" as "draft" | "pending" | "published",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/workshops", { credentials: "same-origin" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Erreur");
      setList(json.workshops ?? []);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = list.filter((w) => {
    if (filter === "all") return true;
    if (filter === "pending") return w.status === "pending" || w.status === "draft";
    return w.status === filter;
  });

  const review = async (w: WorkshopRow, action: "publish" | "reject") => {
    const res = await fetch(`/api/admin/workshops/${w.id}/review`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note: note.trim() || null }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error ?? "Action impossible");
      return;
    }
    toast(action === "publish" ? "Atelier publié sur le site" : "Proposition refusée");
    setDetail(null);
    setNote("");
    await load();
  };

  const openDetail = async (w: WorkshopRow) => {
    setDetail(w);
    setNote(w.admin_note ?? "");
    if (w.status === "published" || w.status === "pending") {
      const res = await fetch(`/api/workshops/${w.id}/registrations`, { credentials: "same-origin" });
      const json = await res.json();
      setRegs(json.registrations ?? []);
    } else setRegs([]);
  };

  const patchReg = async (id: string, status: string) => {
    const res = await fetch(`/api/admin/workshops/registrations/${id}`, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error ?? "Mise à jour impossible");
      return;
    }
    if (status === "cancelled" && json.promotedRegistrationId) {
      toast("Inscription annulée (remboursement si payé) — liste d'attente promue");
    } else if (status === "cancelled") {
      toast("Inscription annulée");
    }
    if (detail) openDetail(detail);
  };

  const cancelReg = (id: string, name: string) => {
    if (!window.confirm(`Annuler l'inscription de ${name} ?\nUn remboursement Stripe sera effectué si l'inscription était payée.`)) return;
    void patchReg(id, "cancelled");
  };

  const markPresent = (id: string) => void patchReg(id, "attended");

  const pending = list.filter((w) => w.status === "pending" || w.status === "draft").length;

  const createWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/workshops", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        proposed_by: form.proposed_by.trim() || null,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast(json.error ?? "Création impossible");
      return;
    }
    toast("Atelier créé");
    setCreateOpen(false);
    setForm({ title: "", description: "", starts_at: "", ends_at: "", capacity: 12, location: "Narcisse", proposed_by: "", status: "pending" });
    await load();
  };

  return (
    <div className="space-y-6">
      <Card eyebrow="Santé sociale" title="Événements et ateliers">
        <p className="text-[13.5px] text-encre/65">
          Créez et publiez des ateliers sur <a href="/ateliers" className="text-bordeaux underline-offset-2 hover:underline">/ateliers</a>. Gérez les inscriptions et la présence le jour J.
        </p>
        <Button className="mt-4" onClick={() => setCreateOpen(true)}>
          Nouvel atelier
        </Button>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["pending", "published", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cx("h-9 rounded-full px-4 text-[13px]", filter === f ? "bg-encre text-ivoire" : "bg-encre/[0.06] hover:bg-encre/10")}
            >
              {f === "pending" ? `À valider${pending ? ` (${pending})` : ""}` : f === "published" ? "En ligne" : "Tous"}
            </button>
          ))}
        </div>
      </Card>

      <Card className="!p-0 overflow-hidden">
        {loading ? (
          <p className="p-6 text-[13px] text-encre/50">Chargement…</p>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <Empty>Aucun atelier dans cette vue.</Empty>
          </div>
        ) : (
          <ul className="divide-y divide-encre/[0.06]">
            {filtered.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 p-5 hover:bg-encre/[0.02]">
                <button type="button" onClick={() => openDetail(w)} className="min-w-0 flex-1 text-left">
                  <div>
                    <p className="font-medium">{w.title}</p>
                    <p className="mt-1 text-[12.5px] text-encre/55">
                      Proposé par {w.proposed_by} · {new Date(w.starts_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })} · {w.capacity} places
                    </p>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[12px] text-encre/50">{STATUS[w.status]}</span>
                  {(w.status === "pending" || w.status === "draft") && (
                    <Button size="sm" onClick={() => openDetail(w)}>
                      Valider
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {createOpen && (
        <Modal open wide title="Nouvel atelier" onClose={() => setCreateOpen(false)}>
          <form onSubmit={(e) => void createWorkshop(e)} className="space-y-3">
            <label className="block text-[12px] app-label">Titre</label>
            <input className="app-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <label className="block text-[12px] app-label">Description</label>
            <textarea className="app-input min-h-24" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[12px] app-label">Début</label>
                <input type="datetime-local" className="app-input" required value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
              </div>
              <div>
                <label className="block text-[12px] app-label">Fin</label>
                <input type="datetime-local" className="app-input" required value={form.ends_at} onChange={(e) => setForm({ ...form, ends_at: e.target.value })} />
              </div>
            </div>
            <label className="block text-[12px] app-label">Capacité</label>
            <input type="number" min={1} max={200} className="app-input" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} />
            <label className="block text-[12px] app-label">Lieu</label>
            <input className="app-input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            <label className="block text-[12px] app-label">Intervenante (id worker, optionnel)</label>
            <input className="app-input" placeholder="UUID ou id legacy" value={form.proposed_by} onChange={(e) => setForm({ ...form, proposed_by: e.target.value })} />
            <label className="block text-[12px] app-label">Statut initial</label>
            <select className="app-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}>
              <option value="pending">À valider</option>
              <option value="draft">Brouillon</option>
              <option value="published">Publié</option>
            </select>
            <Button type="submit">Créer</Button>
          </form>
        </Modal>
      )}

      {detail && (
        <Modal open wide title={detail.title} onClose={() => setDetail(null)}>
          <p className="text-[14px] text-encre/70 whitespace-pre-wrap">{detail.description}</p>
          <p className="mt-2 text-[12.5px] text-encre/50">
            {detail.location} · fin {new Date(detail.ends_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
          </p>

          {(detail.status === "pending" || detail.status === "draft") && (
            <div className="mt-6 space-y-3">
              {detail.status === "draft" && (
                <p className="text-[12.5px] text-bordeaux">Brouillon — vous pouvez publier directement.</p>
              )}
              <label className="block text-[12px] app-label">Note pour l&apos;équipe (optionnel)</label>
              <textarea className="app-input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Motif du refus ou consignes…" />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => review(detail, "publish")}>Publier sur le site</Button>
                <Button variant="danger" onClick={() => review(detail, "reject")}>Refuser</Button>
              </div>
            </div>
          )}

          {detail.status === "published" && (
            <div className="mt-6">
              <Button
                size="sm"
                variant="soft"
                onClick={() => {
                  window.location.href = `/api/workshops/${detail.id}/registrations/export`;
                }}
              >
                Exporter CSV (présences)
              </Button>
            </div>
          )}

          {regs.length > 0 && (
            <div>
              <h3 className="mt-8 font-serif text-[20px]">Inscriptions</h3>
              <ul className="mt-3 max-h-[40vh] divide-y divide-encre/10 overflow-auto text-[13px]">
                {regs.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      {r.full_name} <span className="text-encre/45">({r.email})</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-encre/50">
                        {r.status === "waitlist"
                          ? `#${r.waitlist_position} attente`
                          : r.status === "cancelled" && r.refunded_at
                            ? "Annulée (remboursée)"
                            : r.status}
                      </span>
                      {r.status === "registered" && (
                        <Button size="sm" variant="soft" onClick={() => markPresent(r.id)}>
                          Présent·e
                        </Button>
                      )}
                      {(r.status === "registered" || r.status === "waitlist" || r.status === "attended") && (
                        <Button size="sm" variant="ghost" onClick={() => cancelReg(r.id, r.full_name)}>
                          Annuler
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
