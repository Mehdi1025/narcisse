"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { fetchSalonCatalog } from "./catalogApi";
import { createEmptyAppState } from "./emptyState";
import { fetchUnavailabilities } from "./unavailabilitiesApi";
import {
  apiAssignReservation,
  apiCreateReservation,
  apiPatchReservationStatus,
  fetchReservations,
  type CreateReservationResult,
} from "./reservationsApi";
import type { AppState, Client, Profile, Reservation, Service, Worker, WorkerId } from "./types";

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
  | {
      type: "setReservationStatus";
      id: string;
      status: Reservation["status"];
      by: Profile;
      payment?: { amount_cents: number; payment_method: "carte" | "especes" | "autre" | "offert" };
    }
  | { type: "mergeUnavailabilities"; unavailabilities: AppState["unavailabilities"] }
  | { type: "mergeReservations"; reservations: Reservation[]; clients: Client[] }
  | { type: "mergeCatalog"; workers: Worker[]; services: Service[] };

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
    case "mergeUnavailabilities":
      return { ...s, unavailabilities: a.unavailabilities };
    default:
      return s;
  }
}

type Ctx = {
  state: AppState;
  dispatch: (a: Action) => void | Promise<CreateReservationResult | void>;
  refreshReservations: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  refreshUnavailabilities: () => Promise<void>;
};

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({
  children,
  syncRole = "admin",
}: {
  children: ReactNode;
  syncRole?: "admin" | "prestataire";
}) {
  const [state, dispatchRaw] = useReducer(reducer, undefined, createEmptyAppState);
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

  const refreshUnavailabilities = useCallback(async () => {
    try {
      const unavailabilities = await fetchUnavailabilities(syncRole);
      skipSave.current = true;
      dispatchRaw({ type: "mergeUnavailabilities", unavailabilities });
    } catch (e) {
      console.error("unavailabilities_sync", e instanceof Error ? e.message : e);
    }
  }, [syncRole]);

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
    void Promise.all([refreshReservations(), refreshCatalog(), refreshUnavailabilities()]);
  }, [refreshReservations, refreshCatalog, refreshUnavailabilities]);

  const dispatch = useCallback(
    (a: Action): void | Promise<CreateReservationResult | void> => {
      const sync = async () => {
        switch (a.type) {
          case "createReservation": {
            const created = await apiCreateReservation({
              clientName: a.clientName,
              phone: a.phone,
              email: a.email,
              serviceId: a.serviceId,
              startAt: a.start,
              preference: a.preference,
            });
            await refreshReservations();
            return created;
          }
          case "assign":
            await apiAssignReservation(a.id, a.workerId);
            await refreshReservations();
            return;
          case "cancelReservation":
            await apiPatchReservationStatus(a.id, "annulee");
            await refreshReservations();
            return;
          case "setReservationStatus":
            await apiPatchReservationStatus(a.id, a.status, undefined, a.payment);
            await refreshReservations();
            return;
          default:
            dispatchRaw(a);
        }
      };
      if (
        a.type === "createReservation" ||
        a.type === "assign" ||
        a.type === "cancelReservation" ||
        a.type === "setReservationStatus"
      ) {
        return sync();
      }
      dispatchRaw(a);
    },
    [refreshReservations],
  );

  const value = useMemo(
    () => ({ state, dispatch, refreshReservations, refreshCatalog, refreshUnavailabilities }),
    [state, dispatch, refreshReservations, refreshCatalog, refreshUnavailabilities],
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
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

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