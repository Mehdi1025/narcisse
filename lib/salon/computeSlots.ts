import type { WorkerId } from "@/lib/app/types";
import { canAssign } from "@/lib/app/rules";
import type { AppState } from "@/lib/app/types";
import type { buildSalonAppState } from "@/lib/salon/mapDbToAppState";
import { SLOT_STEP_MIN } from "@/lib/salon/constants";
import { isSalonStartSlotBookable } from "@/lib/salon/slotPolicy";
import { parisParts, parisWallToUtc } from "@/lib/time/paris";

/** Créneaux de début possibles pour une prestation un jour donné (Europe/Paris). */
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

  const slots = new Set<string>();
  const now = new Date();

  for (const w of workers) {
    const startH = Math.floor(w.hours.start);
    const startM = Math.round((w.hours.start % 1) * 60);
    const endH = Math.floor(w.hours.end);
    const endM = Math.round((w.hours.end % 1) * 60);

    let cursor = parisWallToUtc(dateYmd, startH, startM);
    const dayEnd = parisWallToUtc(dateYmd, endH, endM);

    while (cursor.getTime() + svc.duration * 60000 <= dayEnd.getTime()) {
      const parts = parisParts(cursor);
      if (parts.dow !== 0 && w.days.includes(parts.dow)) {
        const startIso = cursor.toISOString();
        const endIso = new Date(cursor.getTime() + svc.duration * 60000).toISOString();
        if (isSalonStartSlotBookable(cursor, now)) {
          const check = canAssign({ ...state, clients: [], version: 0, tasks: [], notifications: [], log: [] } as AppState, w.id, {
            id: "draft",
            serviceId,
            start: startIso,
            end: endIso,
          });
          if (check.ok) slots.add(startIso);
        }
      }
      cursor = new Date(cursor.getTime() + SLOT_STEP_MIN * 60000);
    }
  }

  return [...slots].sort((a, b) => a.localeCompare(b));
}