"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { legalLinks } from "@/content/legal";
import { fetchPublicSalonWorkers, type PublicWorkerOption } from "@/lib/app/catalogApi";
import type { WorkerId } from "@/lib/app/types";
import { fmtDay, fmtTime } from "@/lib/app/rules";
import { salonCancellationShort } from "@/lib/salon/cancellationNotice";
import { formatServicePrice } from "@/lib/salon/formatPrice";
import Header from "@/components/sections/Header";
import Footer from "@/components/sections/Footer";
import Ready from "@/components/providers/Ready";

type Service = { id: string; name: string; pole: string; duration_minutes: number; price_cents: number | null };

const POLE: Record<string, string> = {
  mentale: "Santé mentale",
  physique: "Santé physique",
  sociale: "Santé sociale",
};

export default function ReserverPublic({
  initialServiceId = "",
  initialPrestataire = "",
}: {
  initialServiceId?: string;
  initialPrestataire?: string;
}) {
  const [workers, setWorkers] = useState<PublicWorkerOption[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [serviceId, setServiceId] = useState(initialServiceId);
  const [date, setDate] = useState("");
  const [preference, setPreference] = useState<WorkerId | "">((initialPrestataire as WorkerId) || "");
  const [slots, setSlots] = useState<string[]>([]);
  const [startAt, setStartAt] = useState("");
  const [form, setForm] = useState({ full_name: "", phone: "", email: "" });
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [doneSummary, setDoneSummary] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/public/salon/services").then((r) => r.json()),
      fetchPublicSalonWorkers().catch(() => [] as PublicWorkerOption[]),
    ])
      .then(([svcJson, workerList]) => {
        const list = svcJson.services ?? [];
        setServices(list);
        setWorkers(workerList);
        if (initialServiceId && list.some((s: Service) => s.id === initialServiceId)) {
          setServiceId(initialServiceId);
        } else if (list.length === 1) {
          setServiceId(list[0].id);
        }
        if (initialPrestataire && workerList.some((w: PublicWorkerOption) => w.id === initialPrestataire)) {
          setPreference(initialPrestataire as WorkerId);
        }
      })
      .catch(() => setErr("Impossible de charger les prestations"));
  }, [initialServiceId, initialPrestataire]);

  const loadSlots = useCallback(async () => {
    if (!serviceId || !date) return;
    setErr(null);
    setStartAt("");
    const q = new URLSearchParams({ serviceId, date });
    if (preference) q.set("preference", preference);
    const res = await fetch(`/api/public/salon/slots?${q}`);
    const json = await res.json();
    if (!res.ok) {
      setErr(json.error ?? "Créneaux indisponibles");
      setSlots([]);
      return;
    }
    setSlots(json.slots ?? []);
  }, [serviceId, date, preference]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const book = async () => {
    if (!serviceId || !startAt) return;
    setPending(true);
    setErr(null);
    try {
      const res = await fetch("/api/public/salon/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: form.full_name,
          phone: form.phone,
          email: form.email,
          serviceId,
          startAt,
          preference: preference || null,
        }),
      });
      const json = await res.json();
      if (res.status === 409) {
        setErr(json.error ?? "Ce créneau vient d'être pris, choisissez-en un autre");
        await loadSlots();
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Réservation impossible");
      const first =
        typeof json.workerFirstName === "string"
          ? json.workerFirstName
          : typeof json.workerName === "string"
            ? json.workerName.split(" ")[0]
            : null;
      const when = startAt ? `${fmtDay(startAt)} à ${fmtTime(startAt)}` : "";
      setDoneSummary(
        first && when
          ? `Votre rendez-vous est confirmé avec ${first} le ${when} (heure de Paris).`
          : "Votre rendez-vous est confirmé.",
      );
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erreur");
    } finally {
      setPending(false);
    }
  };

  const minDate = new Date().toISOString().slice(0, 10);

  return (
    <>
      <Header />
      <main className="bg-papier pt-28 text-encre md:pt-32">
        <section className="mx-auto max-w-[640px] px-6 pb-24 md:px-12">
          <p className="eyebrow text-bordeaux">Rendez-vous</p>
          <h1 className="display mt-3 text-[clamp(32px,5vw,48px)]">Prendre rendez-vous</h1>
          <p className="mt-4 text-[15px] text-gris/80">
            Choisissez une prestation et un créneau. Le paiement se fait au salon. Un e-mail de confirmation vous sera envoyé.
          </p>

          {done ? (
            <div className="mt-10 rounded-3xl border border-sauge/30 bg-ivoire/50 p-8">
              <h2 className="font-serif text-[24px]">Merci</h2>
              <p className="mt-3 text-[15px] text-gris/85">{doneSummary}</p>
              <p className="mt-2 text-[14px] text-gris/75">Un e-mail de confirmation vous a été envoyé si votre adresse est valide.</p>
              <p className="mt-4 text-[13px] text-gris/70">{salonCancellationShort()}</p>
              <Link href="/reserver/annuler" className="mt-2 inline-block text-[13px] text-bordeaux underline-offset-2 hover:underline">
                Modifier ou annuler
              </Link>
              <Link href="/" className="btn btn-soft mt-8 inline-flex">
                <span className="btn-label">Retour à l&apos;accueil</span>
              </Link>
            </div>
          ) : (
            <div className="mt-10 space-y-6 rounded-3xl border border-encre/10 bg-ivoire/40 p-6 md:p-8">
              <label className="block">
                <span className="app-label">Prestation</span>
                <select className="app-input mt-1 w-full" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                  <option value="">— Choisir —</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {POLE[s.pole] ?? s.pole} · {s.duration_minutes} min · {formatServicePrice(s.price_cents)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="app-label">Date</span>
                  <input type="date" min={minDate} className="app-input mt-1 w-full" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <label className="block">
                  <span className="app-label">Praticienne (optionnel)</span>
                  <select className="app-input mt-1 w-full" value={preference} onChange={(e) => setPreference(e.target.value as WorkerId | "")}>
                    <option value="">Sans préférence</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {serviceId && date && (
                <div>
                  <span className="app-label">Créneau</span>
                  {slots.length === 0 ? (
                    <p className="mt-2 text-[13px] text-gris/65">Aucun créneau libre ce jour-là. Essayez une autre date ou sans préférence.</p>
                  ) : (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {slots.map((iso) => (
                        <li key={iso}>
                          <button
                            type="button"
                            onClick={() => setStartAt(iso)}
                            className={`rounded-full px-4 py-2 text-[13px] ${startAt === iso ? "bg-encre text-ivoire" : "bg-encre/5 hover:bg-encre/10"}`}
                          >
                            {new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {startAt && (
                <>
                  <label className="block">
                    <span className="app-label">Nom complet</span>
                    <input className="app-input mt-1 w-full" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} />
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="app-label">Téléphone</span>
                      <input className="app-input mt-1 w-full" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
                    </label>
                    <label className="block">
                      <span className="app-label">E-mail</span>
                      <input type="email" className="app-input mt-1 w-full" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
                    </label>
                  </div>
                  <p className="text-[12px] text-gris/65">
                    En validant, vous acceptez le traitement de vos données pour la gestion du rendez-vous (
                    <Link href={legalLinks.privacy} className="underline">
                      confidentialité
                    </Link>
                    ).
                  </p>
                  <button type="button" className="btn btn-fill w-full sm:w-auto" disabled={pending} onClick={() => void book()}>
                    <span className="btn-label">{pending ? "Envoi…" : "Confirmer le rendez-vous"}</span>
                  </button>
                </>
              )}

              {err && <p className="text-[13px] text-bordeaux">{err}</p>}
            </div>
          )}
        </section>
      </main>
      <Footer />
      <Ready />
    </>
  );
}