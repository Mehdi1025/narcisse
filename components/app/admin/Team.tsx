"use client";
import { useCallback, useEffect, useState } from "react";
import { decideUnavailability } from "@/lib/app/unavailabilitiesApi";
import { patchPrestataire } from "@/lib/app/workersApi";
import { useStore, useToast } from "@/lib/app/store";
import { fmtShort, fmtTime, impactedBy, occupancy, startOfDay } from "@/lib/app/rules";
import { SKILLS } from "@/lib/app/seed";
import { Avatar, Button, Card, Empty, Field, Meter, PoleDot, cx, workerTone } from "../ui";

type ApiPrestataire = {
  worker: { id: string; name: string; initials: string };
  raw: {
    id: string;
    active: boolean;
    bookable_online: boolean;
    first_name: string;
    last_name: string;
  };
  profile: { username: string } | null;
};

export default function Team() {
  const { state, dispatch, refreshCatalog, refreshUnavailabilities, refreshReservations } = useStore();
  const toast = useToast();
  const [rows, setRows] = useState<ApiPrestataire[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFirst, setInviteFirst] = useState("");
  const [inviteLast, setInviteLast] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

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

  const toggleFlag = async (id: string, field: "active" | "bookable_online", value: boolean) => {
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

  const today = startOfDay(new Date());
  const offs = [...state.unavailabilities].sort((a, b) => (a.status === "en_attente" ? -1 : 1) - (b.status === "en_attente" ? -1 : 1) || a.start.localeCompare(b.start));

  return (
    <div className="space-y-6">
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

              <div className="mt-4 flex flex-wrap gap-4 text-[13px]">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={raw.active} disabled={busy === w.id + "active"} onChange={() => void toggleFlag(w.id, "active", !raw.active)} />
                  Actif
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={raw.bookable_online} disabled={busy === w.id + "bookable_online"} onChange={() => void toggleFlag(w.id, "bookable_online", !raw.bookable_online)} />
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

                  <p className="app-label mb-2 mt-5">Compétences — tâches internes (démo locale)</p>
                  <div className="flex flex-wrap gap-2">
                    {SKILLS.map((k) => {
                      const on = demo.skills.includes(k);
                      return (
                        <button
                          key={k}
                          onClick={() => dispatch({ type: "toggleSkill", workerId: w.id, skill: k })}
                          className={cx("h-8 rounded-full border px-3 text-[12.5px] transition-colors", on ? `border-transparent ${workerTone(w.id).soft} ${workerTone(w.id).text}` : "border-encre/15 text-encre/55 hover:border-encre/40")}
                          aria-pressed={on}
                        >
                          {k}
                        </button>
                      );
                    })}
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
    </div>
  );
}