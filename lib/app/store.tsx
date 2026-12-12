"use client";
// Tâches / indispos : démo locale. Réservations salon : API `/api/reservations`.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { fetchSalonCatalog } from "./catalogApi";
import {
  apiAssignReservation,
  apiCreateReservation,
  apiPatchReservationStatus,
  fetchReservations,
} from "./reservationsApi";
import { canTake, fmtShort, impactedBy, serviceOf, workerName } from "./rules";
import { createSeed, STATE_VERSION } from "./seed";
import type { AppState, Client, Priority, Profile, Reservation, Service, Task, Worker, WorkerId } from "./types";

const KEY = "narcisse-demo-state";
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;
const now = () => new Date().toISOString();

export type Action =
  | { type: "assign"; id: string; workerId: WorkerId; by: Profile }
  | { type: "cancelReservation"; id: string; by: Profile }
  | {
      type: "createReservation";
      clientName: string;
      phone: string;
      email: string;
      serviceId: string;
      start: string;
      preference: WorkerId | null;
    }
  | { type: "setReservationStatus"; id: string; status: Reservation["status"]; by: Profile }
  | { type: "publishTask"; task: { title: string; description: string; pole: Task["pole"]; skill: string | null; priority: Priority; due: string; requiresValidation: boolean } }
  | { type: "takeTask"; id: string; workerId: WorkerId }
  | { type: "decideTask"; id: string; approve: boolean }
  | { type: "assignTask"; id: string; workerId: WorkerId }
  | { type: "setTaskStatus"; id: string; status: Task["status"]; by: Profile }
  | { type: "requestOff"; workerId: WorkerId; start: string; end: string; reason: string }
  | { type: "decideOff"; id: string; approve: boolean }
  | { type: "toggleService"; workerId: WorkerId; serviceId: string }
  | { type: "toggleSkill"; workerId: WorkerId; skill: string }
  | { type: "incident"; by: WorkerId; text: string }
  | { type: "readAll"; to: Profile }
  | { type: "mergeReservations"; reservations: Reservation[]; clients: Client[] }
  | { type: "mergeCatalog"; workers: Worker[]; services: Service[] }
  | { type: "replace"; state: AppState }
  | { type: "reset" };

function notify(s: AppState, to: Profile, text: string): AppState {
  return { ...s, notifications: [{ id: uid("n"), to, text, at: now(), read: false }, ...s.notifications].slice(0, 80) };
}
function log(s: AppState, actor: Profile | "systeme", text: string): AppState {
  return { ...s, log: [{ id: uid("l"), at: now(), actor, text }, ...s.log].slice(0, 120) };
}
const who = (s: AppState, p: Profile) => (p === "admin" ? "L'administratrice" : workerName(s, p));

function reducer(s: AppState, a: Action): AppState {
  switch (a.type) {
    case "assign":
    case "cancelReservation":
    case "createReservation":
    case "setReservationStatus":
      return s;
    case "mergeReservations": {
      const clientMap = new Map(s.clients.map((c) => [c.id, c]));
      for (const c of a.clients) clientMap.set(c.id, c);
      return { ...s, reservations: a.reservations, clients: [...clientMap.values()] };
    }
    case "mergeCatalog":
      return { ...s, workers: a.workers, services: a.services };
    case "publishTask": {
      const t: Task = { ...a.task, id: uid("t"), status: "disponible", assignee: null, createdAt: now() };
      let n: AppState = { ...s, tasks: [t, ...s.tasks] };
      for (const w of s.workers) if (!t.skill || w.skills.includes(t.skill)) n = notify(n, w.id, `Nouvelle tâche disponible : « ${t.title} ».`);
      return log(n, "admin", `Tâche publiée : « ${t.title} ».`);
    }
    case "takeTask": {
      const t = s.tasks.find((x) => x.id === a.id);
      const w = s.workers.find((x) => x.id === a.workerId);
      if (!t || !w || !canTake(w, t).ok) return s;
      const status = t.requiresValidation ? "demandee" : "attribuee";
      let n: AppState = { ...s, tasks: s.tasks.map((x) => (x.id === a.id ? { ...x, status, assignee: a.workerId } : x)) };
      n = notify(n, "admin", t.requiresValidation ? `${w.name} demande la tâche « ${t.title} ».` : `${w.name} a pris la tâche « ${t.title} ».`);
      return log(n, a.workerId, `${w.name} ${t.requiresValidation ? "demande" : "prend"} « ${t.title} ».`);
    }
    case "decideTask": {
      const t = s.tasks.find((x) => x.id === a.id);
      if (!t || t.status !== "demandee" || !t.assignee) return s;
      let n: AppState = { ...s, tasks: s.tasks.map((x) => (x.id === a.id ? (a.approve ? { ...x, status: "attribuee" } : { ...x, status: "disponible", assignee: null }) : x)) };
      n = notify(n, t.assignee, a.approve ? `Tâche validée pour vous : « ${t.title} ».` : `Demande refusée : « ${t.title} ».`);
      return log(n, "admin", `Demande de ${workerName(s, t.assignee)} sur « ${t.title} » ${a.approve ? "acceptée" : "refusée"}.`);
    }
    case "assignTask": {
      const t = s.tasks.find((x) => x.id === a.id);
      if (!t) return s;
      let n: AppState = { ...s, tasks: s.tasks.map((x) => (x.id === a.id ? { ...x, status: "attribuee", assignee: a.workerId } : x)) };
      n = notify(n, a.workerId, `Tâche attribuée : « ${t.title} ».`);
      return log(n, "admin", `« ${t.title} » attribuée à ${workerName(s, a.workerId)}.`);
    }
    case "setTaskStatus": {
      const t = s.tasks.find((x) => x.id === a.id);
      if (!t) return s;
      const back = a.status === "en_cours" && t.status === "terminee";
      let n: AppState = { ...s, tasks: s.tasks.map((x) => (x.id === a.id ? { ...x, status: a.status } : x)) };
      if (a.status === "terminee") n = notify(n, "admin", `${workerName(s, t.assignee)} a terminé « ${t.title} » — à valider.`);
      if (a.status === "validee" && t.assignee) n = notify(n, t.assignee, `Tâche validée : « ${t.title} ». Merci !`);
      if (back && t.assignee) n = notify(n, t.assignee, `« ${t.title} » est à reprendre.`);
      const label = { en_cours: back ? "renvoyée à reprendre" : "démarrée", terminee: "terminée", validee: "validée", disponible: "remise en disponible", demandee: "demandée", attribuee: "attribuée" }[a.status];
      return log(n, a.by, `« ${t.title} » ${label}.`);
    }
    case "requestOff": {
      const u = { id: uid("u"), workerId: a.workerId, start: a.start, end: a.end, reason: a.reason, status: "en_attente" as const };
      const imp = impactedBy(s, a.workerId, a.start, a.end).length;
      let n: AppState = { ...s, unavailabilities: [u, ...s.unavailabilities] };
      n = notify(n, "admin", `${workerName(s, a.workerId)} déclare une indisponibilité (${fmtShort(a.start)})${imp ? ` — ${imp} rendez-vous impacté(s)` : ""}.`);
      return log(n, a.workerId, `Indisponibilité déclarée par ${workerName(s, a.workerId)}.`);
    }
    case "decideOff": {
      const u = s.unavailabilities.find((x) => x.id === a.id);
      if (!u) return s;
      let n: AppState = { ...s, unavailabilities: s.unavailabilities.map((x) => (x.id === a.id ? { ...x, status: a.approve ? "validee" : "refusee" } : x)) };
      // Réaffectation des RDV : synchronisée via API dans dispatch (decideOff).
      n = notify(n, u.workerId, `Indisponibilité du ${fmtShort(u.start)} ${a.approve ? "validée" : "refusée"}.`);
      return log(n, "admin", `Indisponibilité de ${workerName(s, u.workerId)} ${a.approve ? "validée" : "refusée"}.`);
    }
    case "toggleService":
    case "toggleSkill": {
      const field = a.type === "toggleService" ? "services" : "skills";
      const value = a.type === "toggleService" ? a.serviceId : a.skill;
      const n: AppState = {
        ...s,
        workers: s.workers.map((w) => (w.id === a.workerId ? { ...w, [field]: w[field].includes(value) ? w[field].filter((x) => x !== value) : [...w[field], value] } : w)),
      };
      const label = a.type === "toggleService" ? serviceOf(s, value)?.name : value;
      const w = n.workers.find((x) => x.id === a.workerId)!;
      return log(n, "admin", `${label} ${w[field].includes(value) ? "ajouté(e) à" : "retiré(e) de"} ${w.name}.`);
    }
    case "incident": {
      const n = notify(s, "admin", `Incident signalé par ${workerName(s, a.by)} : ${a.text}`);
      return log(n, a.by, `Incident signalé par ${workerName(s, a.by)} : ${a.text}`);
    }
    case "readAll":
      return { ...s, notifications: s.notifications.map((x) => (x.to === a.to ? { ...x, read: true } : x)) };
    case "replace":
      return a.state;
    case "reset": {
      const seed = createSeed();
      seed.reservations = [];
      return seed;
    }
  }
}

const StoreCtx = createContext<Ctx | null>(null);

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed.version === STATE_VERSION) {
        return { ...parsed, reservations: [] };
      }
    }
  } catch {}
  const seed = createSeed();
  seed.reservations = [];
  return seed;
}

type Ctx = {
  state: AppState;
  dispatch: (a: Action) => void | Promise<void>;
  refreshReservations: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
};

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatchRaw] = useReducer(reducer, undefined, load);
  const stateRef = useRef(state);
  stateRef.current = state;
  const skipSave = useRef(false);

  const applyReservations = useCallback((reservations: Reservation[], clients: Client[]) => {
    skipSave.current = true;
    dispatchRaw({ type: "mergeReservations", reservations, clients });
  }, []);

  const refreshReservations = useCallback(async () => {
    try {
      const { reservations, clients } = await fetchReservations();
      applyReservations(reservations, clients);
    } catch (e) {
      console.error("reservations_sync", e instanceof Error ? e.message : e);
    }
  }, [applyReservations]);

  const refreshCatalog = useCallback(async () => {
    try {
      const { workers, services } = await fetchSalonCatalog();
      skipSave.current = true;
      dispatchRaw({ type: "mergeCatalog", workers, services });
    } catch (e) {
      console.error("catalog_sync", e instanceof Error ? e.message : e);
    }
  }, []);

  useEffect(() => {
    void Promise.all([refreshReservations(), refreshCatalog()]);
  }, [refreshReservations, refreshCatalog]);

  useEffect(() => {
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try {
        skipSave.current = true;
        dispatchRaw({ type: "replace", state: JSON.parse(e.newValue) });
      } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const dispatch = useCallback(
    (a: Action) => {
      const sync = async () => {
        try {
          switch (a.type) {
            case "createReservation":
              await apiCreateReservation({
                clientName: a.clientName,
                phone: a.phone,
                email: a.email,
                serviceId: a.serviceId,
                startAt: a.start,
                preference: a.preference,
              });
              await refreshReservations();
              return;
            case "assign":
              await apiAssignReservation(a.id, a.workerId);
              await refreshReservations();
              return;
            case "cancelReservation":
              await apiPatchReservationStatus(a.id, "annulee");
              await refreshReservations();
              return;
            case "setReservationStatus":
              await apiPatchReservationStatus(a.id, a.status);
              await refreshReservations();
              return;
            case "decideOff": {
              const s = stateRef.current;
              const u = s.unavailabilities.find((x) => x.id === a.id);
              const impacted = a.approve && u ? impactedBy(s, u.workerId, u.start, u.end) : [];
              dispatchRaw(a);
              if (impacted.length && u) {
                const note = `Réaffectation suite à l'indisponibilité de ${workerName(s, u.workerId)}`;
                for (const r of impacted) {
                  await apiPatchReservationStatus(r.id, "a_affecter", note);
                }
                await refreshReservations();
              }
              return;
            }
            default:
              dispatchRaw(a);
          }
        } catch (e) {
          console.error("dispatch", a.type, e instanceof Error ? e.message : e);
          throw e;
        }
      };
      if (
        a.type === "createReservation" ||
        a.type === "assign" ||
        a.type === "cancelReservation" ||
        a.type === "setReservationStatus" ||
        a.type === "decideOff"
      ) {
        return sync();
      }
      dispatchRaw(a);
    },
    [refreshReservations],
  );

  const value = useMemo(
    () => ({ state, dispatch, refreshReservations, refreshCatalog }),
    [state, dispatch, refreshReservations, refreshCatalog],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore hors StoreProvider");
  return c;
}

/** Toasts éphémères (retour d'action). */
type Toast = { id: string; text: string; tone: "ok" | "warn" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = uid("toast");
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[80] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`app-toast rounded-full px-5 py-2.5 text-[13px] shadow-lg ${t.tone === "ok" ? "bg-encre text-ivoire" : "bg-bordeaux text-papier"}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
