import type { WorkerId } from "@/lib/app/types";
import { canAssign } from "@/lib/app/rules";
import type { AppState } from "@/lib/app/types";
import type { buildSalonAppState } from "@/lib/salon/mapDbToAppState";

const STEP_MIN = 15;

/** Créneaux de début possibles pour une prestation un jour donné (Europe/Paris, interprétation via Date locale serveur). */
export function computeSalonSlots(
  state: ReturnType<typeof buildSalonAppState>,
  serviceId: string,
  dateYmd: string,
  preference: WorkerId | null,
): string[] {
  const svc = state.services.find((s) => s.id === serviceId);
  if (!svc) return [];

  const workers = preference
    ? state.workers.filter((w) => w.id === preference)
    : state.workers.filter((w) => w.services.includes(serviceId));

  if (workers.length === 0) return [];

  const [y, m, d] = dateYmd.split("-").map(Number);
  const slots = new Set<string>();
  const now = Date.now();

  for (const w of workers) {
    const startH = Math.floor(w.hours.start);
    const startM = Math.round((w.hours.start % 1) * 60);
    const endH = Math.floor(w.hours.end);
    const endM = Math.round((w.hours.end % 1) * 60);

    let cursor = new Date(y, m - 1, d, startH, startM, 0, 0);
    const dayEnd = new Date(y, m - 1, d, endH, endM, 0, 0);

    while (cursor.getTime() + svc.duration * 60000 <= dayEnd.getTime()) {
      if (cursor.getDay() !== 0 && w.days.includes(cursor.getDay())) {
        const startIso = cursor.toISOString();
        const endIso = new Date(cursor.getTime() + svc.duration * 60000).toISOString();
        if (cursor.getTime() >= now - 60_000) {
          const check = canAssign({ ...state, clients: [], version: 0, tasks: [], notifications: [], log: [] } as AppState, w.id, {
            id: "draft",
            serviceId,
            start: startIso,
            end: endIso,
          });
          if (check.ok) slots.add(startIso);
        }
      }
      cursor = new Date(cursor.getTime() + STEP_MIN * 60000);
    }
  }

  return [...slots].sort((a, b) => a.localeCompare(b));
}