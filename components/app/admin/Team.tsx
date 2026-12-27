"use client";
import { useCallback, useEffect, useState } from "react";
import { decideUnavailability } from "@/lib/app/unavailabilitiesApi";
import { patchPrestataire } from "@/lib/app/workersApi";
import { useStore, useToast } from "@/lib/app/store";
import { fmtShort, fmtTime, impactedBy, occupancy, startOfDay } from "@/lib/app/rules";
import AdminSalonProfil from "./AdminSalonProfil";
import PrestataireDocuments from "./PrestataireDocuments";
import { Avatar, Button, Card, Empty, Field, Meter, Modal, PoleDot, cx, workerTone } from "../ui";

type ApiPrestataire = {
  worker: { id: string; name: string; initials: string };
  raw: {
    id: string;
    active: boolean;
    bookable_online: boolean;
    first_name: string;
    last_name: string;
    commission_rate: number | null;
  };
  profile: { username: string } | null;
};

export default function Team() {
  const { state, refreshCatalog, refreshUnavailabilities, refreshReservations } = useStore();
  const toast = useToast();
  const [rows, setRows] = useState<ApiPrestataire[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFirst, setInviteFirst] = useState("");
  const [inviteLast, setInviteLast] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [deactivate, setDeactivate] = useState<{
    id: string;
    name: string;
    reservations: { id: string; start_at: string; client_name: string }[];
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/prestataires", { credentials: "same-origin" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Chargement impossible");
      setRows(json.prestataires ?? []);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur prestataires");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !inviteFirst.trim()) return;
    setBusy("invite");
    try {
      const res = await fetch("/api/admin/prestataires", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          first_name: inviteFirst.trim(),
          last_name: inviteLast.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Invitation impossible");
      toast(`Invitation envoyée à ${inviteEmail.trim()}`);
      setInviteEmail("");
      setInviteFirst("");
      setInviteLast("");
      await load();
      await refreshCatalog();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erreur", "warn");
    } finally {
      setBusy(null);
    }
  };

  const toggleFlag = async (id: string, field: "active" | "bookable_online", value: boolean, name: string) => {
    if (field === "active" && !value) {
      const res = await fetch(`/api/admin/prestataires/${encodeURIComponent(id)}/impact-desactivation`, {
        credentials: "same-origin",
      });
      const json = await res.json();
      if (!res.ok) {
        toast(json.error ?? "Erreur", "warn");
        return;
      }
      setDeactivate({ id, name, reservations: json.reservations ?? [] });
      return;
    }
    setBusy(id + field);
    try {
      await patchPrestataire(id, { [field]: value });
      await load();
      await refreshCatalog();
      toast("Prestataire mis à jour");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur", "warn");
    } finally {
      setBusy(null);
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivate) return;
    setBusy(deactivate.id + "active");
    try {
      const r = await patchPrestataire(deactivate.id, { active: false, confirm_deactivation: true });
      await load();
      await refreshCatalog();
      await refreshReservations();
      toast(
        r.impactedReservations?.length
          ? `Prestataire désactivée — ${r.impactedReservations.length} RDV à réaffecter`
          : "Prestataire désactivée",
        "warn",
      );
      setDeactivate(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur", "warn");
    } finally {
      setBusy(null);
    }
  };

  const today = startOfDay(new Date());
  const offs = [...state.unavailabilities].sort((a, b) => (a.status === "en_attente" ? -1 : 1) - (b.status === "en_attente" ? -1 : 1) || a.start.localeCompare(b.start));

  return (
    <div className="space-y-6">
      <AdminSalonProfil />
      <Card eyebrow="Lot P" title="Inviter un prestataire">
        <form onSubmit={(e) => void invite(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="E-mail">
            <input className="app-input" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
          </Field>
          <Field label="Prénom">
            <input className="app-input" value={inviteFirst} onChange={(e) => setInviteFirst(e.target.value)} required />
          </Field>
          <Field label="Nom">
            <input className="app-input" value={inviteLast} onChange={(e) => setInviteLast(e.target.value)} />
          </Field>
          <div className="flex items-end">
            <Button type="submit" disabled={busy === "invite"} className="w-full sm:w-auto">
              Inviter
            </Button>
          </div>
        </form>
      </Card>

      <PrestataireDocuments workers={rows.map((r) => ({ id: r.worker.id, name: r.worker.name }))} />

      <div className="grid gap-6 xl:grid-cols-2">
        {rows.map(({ worker: w, raw }) => {
          const demo = state.workers.find((x) => x.id === w.id);
          const occ = demo ? occupancy(state, w.id, today, 7) : 0;
          return (
            <Card key={w.id}>
              <div className="flex items-center gap-4">
                <Avatar id={w.id} label={w.initials} size={52} />
                <div className="flex-1">
                  <h2 className="font-serif text-[26px] leading-tight">{w.name}</h2>
                  <p className="text-[12.5px] text-encre/55">{raw.active ? "Actif" : "Inactif"} · {raw.bookable_online ? "Réservable en ligne" : "Hors ligne"}</p>
                </div>
                {demo && (
                  <div className="w-28 text-right">
                    <p className="font-serif text-[26px] leading-none">{Math.round(occ * 100)} %</p>
                    <p className="mb-1.5 text-[11px] text-encre/45">occupation 7 j</p>
                    <Meter value={occ} color={workerTone(w.id).bg} />
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-end gap-4 text-[13px]">
                <Field label="Part reversée (%)">
                  <input
                    className="app-input w-28"
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    defaultValue={raw.commission_rate ?? ""}
                    key={`${w.id}-${raw.commission_rate ?? "x"}`}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      const rate = v === "" ? null : Number(v);
                      if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100)) {
                        toast("Taux invalide (0–100)", "warn");
                        return;
                      }
                      void (async () => {
                        try {
                          await patchPrestataire(w.id, { commission_rate: rate });
                          await load();
                          toast("Taux enregistré");
                        } catch (err) {
                          toast(err instanceof Error ? err.message : "Erreur", "warn");
                        }
                      })();
                    }}
                  />
                </Field>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={raw.active} disabled={busy === w.id + "active"} onChange={() => void toggleFlag(w.id, "active", !raw.active, w.name)} />
                  Actif
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={raw.bookable_online} disabled={busy === w.id + "bookable_online"} onChange={() => void toggleFlag(w.id, "bookable_online", !raw.bookable_online, w.name)} />
                  Réservable en ligne
                </label>
              </div>

              {demo && (
                <>
                  <p className="app-label mb-2 mt-6">Habilitations — prestations réalisables</p>
                  <div className="flex flex-wrap gap-2">
                    {state.services.map((s) => {
                      const on = demo.services.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          onClick={() => {
                            const next = on ? demo.services.filter((x) => x !== s.id) : [...demo.services, s.id];
                            void (async () => {
                              try {
                                const r = await patchPrestataire(w.id, { service_ids: next });
                                await refreshCatalog();
                                if (r.futureAppointmentsCount && r.futureAppointmentsCount > 0) {
                                  toast(`${s.name} retiré — ${r.futureAppointmentsCount} RDV à réaffecter.`, "warn");
                                } else {
                                  toast(`${s.name} ${on ? "retiré" : "ajouté"}`);
                                }
                              } catch (e) {
                                toast(e instanceof Error ? e.message : "Erreur", "warn");
                              }
                            })();
                          }}
                          className={cx("inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] transition-colors", on ? "border-encre bg-encre text-ivoire" : "border-encre/15 text-encre/60 hover:border-encre/40")}
                          aria-pressed={on}
                        >
                          <PoleDot pole={s.pole} />
                          {s.name}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={() =>
                        void (async () => {
                          try {
                            const res = await fetch(`/api/admin/prestataires/${w.id}/renvoyer-invitation`, {
                              method: "POST",
                              credentials: "same-origin",
                            });
                            const json = await res.json();
                            if (!res.ok) throw new Error(json.error);
                            toast("Invitation renvoyée");
                          } catch (e) {
                            toast(e instanceof Error ? e.message : "Erreur", "warn");
                          }
                        })()
                      }
                    >
                      Renvoyer l&apos;invitation
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void (async () => {
                          try {
                            const res = await fetch(`/api/admin/prestataires/${w.id}/reinitialiser-acces`, {
                              method: "POST",
                              credentials: "same-origin",
                            });
                            const json = await res.json();
                            if (!res.ok) throw new Error(json.error);
                            toast("E-mail de réinitialisation envoyé");
                          } catch (e) {
                            toast(e instanceof Error ? e.message : "Erreur", "warn");
                          }
                        })()
                      }
                    >
                      Réinitialiser l&apos;accès
                    </Button>
                  </div>
                </>
              )}
            </Card>
          );
        })}
      </div>

      <Card eyebrow="Absences" title="Indisponibilités">
        {offs.length === 0 ? (
          <Empty>Aucune indisponibilité déclarée.</Empty>
        ) : (
          <ul className="divide-y divide-encre/[0.07]">
            {offs.map((u) => {
              const imp = impactedBy(state, u.workerId, u.start, u.end);
              const w = state.workers.find((x) => x.id === u.workerId);
              return (
                <li key={u.id} className="flex flex-wrap items-center gap-4 py-4">
                  {w ? <Avatar id={w.id} label={w.initials} size={34} /> : null}
                  <div className="min-w-[200px] flex-1">
                    <p className="text-[14px]">
                      <span className="font-medium">{w?.name ?? u.workerId}</span> — <span className="first-letter:uppercase">{fmtShort(u.start)}</span>, {fmtTime(u.start)}–{fmtTime(u.end)}
                    </p>
                    <p className="text-[12.5px] text-encre/55">
                      {u.reason}
                      {u.status === "en_attente" && ` · ${imp.length ? `${imp.length} rendez-vous impactés` : "aucun rendez-vous impacté"}`}
                    </p>
                  </div>
                  {u.status === "en_attente" ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          void (async () => {
                            try {
                              const r = await decideUnavailability(u.id, true);
                              await refreshUnavailabilities();
                              await refreshReservations();
                              toast(r.impactedReservationIds?.length ? `Validée — ${r.impactedReservationIds.length} RDV en file` : "Indisponibilité validée");
                            } catch (e) {
                              toast(e instanceof Error ? e.message : "Erreur", "warn");
                            }
                          })();
                        }}
                      >
                        Valider
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          void (async () => {
                            try {
                              await decideUnavailability(u.id, false);
                              await refreshUnavailabilities();
                              toast("Indisponibilité refusée", "warn");
                            } catch (e) {
                              toast(e instanceof Error ? e.message : "Erreur", "warn");
                            }
                          })();
                        }}
                      >
                        Refuser
                      </Button>
                    </div>
                  ) : (
                    <span className={cx("rounded-full px-3 py-1 text-[12px]", u.status === "validee" ? "bg-sauge/20 text-sauge-fonce" : "bg-encre/[0.05] text-encre/50")}>
                      {u.status === "validee" ? "Validée" : "Refusée"}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {deactivate && (
        <Modal open title={`Désactiver ${deactivate.name}`} onClose={() => setDeactivate(null)}>
          <p className="text-[14px] text-encre/70">
            Les rendez-vous confirmés futurs seront remis en file « à affecter » et le compte sera bloqué.
          </p>
          {deactivate.reservations.length > 0 ? (
            <ul className="mt-4 max-h-48 space-y-2 overflow-auto text-[13px]">
              {deactivate.reservations.map((r) => (
                <li key={r.id}>
                  {new Date(r.start_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} — {r.client_name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-[13px] text-encre/50">Aucun rendez-vous confirmé futur.</p>
          )}
          <div className="mt-6 flex gap-2">
            <Button variant="danger" disabled={busy === deactivate.id + "active"} onClick={() => void confirmDeactivate()}>
              Confirmer la désactivation
            </Button>
            <Button variant="ghost" onClick={() => setDeactivate(null)}>
              Annuler
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}