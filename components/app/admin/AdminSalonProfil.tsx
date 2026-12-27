"use client";

import { useCallback, useEffect, useState } from "react";
import { useStore, useToast } from "@/lib/app/store";
import { Button, Card, Field } from "../ui";

export default function AdminSalonProfil() {
  const { state, refreshCatalog } = useStore();
  const toast = useToast();
  const [enabled, setEnabled] = useState(false);
  const [hoursStart, setHoursStart] = useState(9);
  const [hoursEnd, setHoursEnd] = useState(18);
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/agenda-profil", { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return;
    setEnabled(Boolean(json.enabled));
    if (json.worker) {
      setHoursStart(Number(json.worker.hours_start));
      setHoursEnd(Number(json.worker.hours_end));
      setServiceIds(json.worker.service_ids ?? []);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setPending(true);
    try {
      const res = await fetch("/api/admin/agenda-profil", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          hours_start: hoursStart,
          hours_end: hoursEnd,
          service_ids: serviceIds,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Erreur");
      toast("Profil agenda enregistré");
      await refreshCatalog();
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur", "warn");
    } finally {
      setPending(false);
    }
  };

  return (
    <Card eyebrow="Lot P — C7" title="Je réalise aussi des prestations">
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Activer mon agenda prestataire (réservations assignées à moi)
      </label>
      {enabled && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Début (heures, pas 15 min)">
            <input type="number" step={0.25} className="app-input" value={hoursStart} onChange={(e) => setHoursStart(Number(e.target.value))} />
          </Field>
          <Field label="Fin (heures)">
            <input type="number" step={0.25} className="app-input" value={hoursEnd} onChange={(e) => setHoursEnd(Number(e.target.value))} />
          </Field>
          <div className="sm:col-span-2">
            <p className="app-label mb-2">Prestations que je réalise</p>
            <div className="flex flex-wrap gap-2">
              {state.services.map((s) => {
                const on = serviceIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setServiceIds(on ? serviceIds.filter((x) => x !== s.id) : [...serviceIds, s.id])}
                    className={`h-8 rounded-full border px-3 text-[12.5px] ${on ? "border-encre bg-encre text-ivoire" : "border-encre/15"}`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <Button className="mt-4" disabled={pending} onClick={() => void save()}>
        Enregistrer
      </Button>
    </Card>
  );
}