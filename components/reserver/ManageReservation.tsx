"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fmtDay, fmtTime } from "@/lib/app/rules";
import Header from "@/components/sections/Header";
import Footer from "@/components/sections/Footer";
import Ready from "@/components/providers/Ready";

type Payload = {
  status: string;
  start_at: string;
  end_at: string;
  service_name: string;
  worker_name: string | null;
  can_cancel: boolean;
  cancel_min_hours: number;
};

export default function ManageReservation({ token }: { token: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    fetch(`/api/public/salon/manage/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "Introuvable");
        setData(json.reservation as Payload);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : "Erreur"));
  }, [token]);

  const cancel = async () => {
    if (!confirm("Confirmer l'annulation de ce rendez-vous ?")) return;
    setPending(true);
    setErr(null);
    try {
      const res = await fetch(`/api/public/salon/manage/${encodeURIComponent(token)}/cancel`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Annulation impossible");
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erreur");
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Header />
      <main className="bg-papier pt-28 text-encre md:pt-32">
        <section className="mx-auto max-w-[640px] px-6 pb-24 md:px-12">
          <p className="eyebrow text-bordeaux">Votre rendez-vous</p>
          <h1 className="display mt-3 text-[clamp(28px,4vw,40px)]">Gérer ma réservation</h1>

          {err && <p className="mt-6 text-[14px] text-bordeaux">{err}</p>}

          {done ? (
            <div className="mt-8 rounded-3xl border border-sauge/30 bg-ivoire/50 p-8">
              <p className="text-[15px]">Votre rendez-vous a été annulé. L&apos;équipe en a été informée.</p>
              <Link href="/reserver" className="btn btn-soft mt-6 inline-flex">
                <span className="btn-label">Nouveau rendez-vous</span>
              </Link>
            </div>
          ) : data ? (
            <div className="mt-8 space-y-4 rounded-3xl border border-encre/10 bg-ivoire/40 p-6 text-[15px]">
              <p>
                <strong>{data.service_name}</strong>
              </p>
              <p>
                {fmtDay(data.start_at)} à {fmtTime(data.start_at)}
                {data.worker_name ? ` · ${data.worker_name}` : ""}
              </p>
              <p className="text-[13px] text-gris/70">Statut : {data.status}</p>
              {data.can_cancel ? (
                <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => void cancel()}>
                  <span className="btn-label">{pending ? "Annulation…" : "Annuler ce rendez-vous"}</span>
                </button>
              ) : (
                <p className="text-[13px] text-gris/70">
                  L&apos;annulation en ligne n&apos;est plus possible (moins de {data.cancel_min_hours} h avant le rendez-vous).
                  Contactez le salon.
                </p>
              )}
            </div>
          ) : !err ? (
            <p className="mt-6 text-encre/55">Chargement…</p>
          ) : null}
        </section>
      </main>
      <Footer />
      <Ready />
    </>
  );
}