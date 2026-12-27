import type { WorkerId } from "@/lib/app/types";
import { canAssign } from "@/lib/app/rules";
import type { AppState } from "@/lib/app/types";
import type { buildSalonAppState } from "@/lib/salon/mapDbToAppState";
import { SLOT_STEP_MIN } from "@/lib/salon/constants";
import { isSalonStartSlotBookable } from "@/lib/salon/slotPolicy";
import {
  effectiveSalonDayWindow,
  slotOverlapsClosure,
  slotWithinOpeningHours,
} from "@/lib/salon/salonSlotEnv";
import type { SalonSlotConfig } from "@/lib/salon/loadSalonSettings";
import { parisParts, parisWallToUtc } from "@/lib/time/paris";

/** Créneaux de début possibles pour une prestation un jour donné (Europe/Paris). */
export function computeSalonSlots(
  state: ReturnType<typeof buildSalonAppState>,
  serviceId: string,
  dateYmd: string,
  preference: WorkerId | null,
  slotConfig?: SalonSlotConfig,
): string[] {
  const svc = state.services.find((s) => s.id === serviceId);
  if (!svc) return [];

  const workers = preference
    ? state.workers.filter((w) => w.id === preference)
    : state.workers.filter((w) => w.services.includes(serviceId));

  if (workers.length === 0) return [];

  const slots = new Set<string>();
  const now = new Date();

  const policy = slotConfig?.policy;
  const openingHours = slotConfig?.openingHours;
  const closures = slotConfig?.closures ?? [];

  for (const w of workers) {
    let startH: number;
    let startM: number;
    let endH: number;
    let endM: number;
    if (openingHours?.length) {
      const win = effectiveSalonDayWindow(dateYmd, w.hours.start, w.hours.end, openingHours);
      if (!win) continue;
      ({ startH, startM, endH, endM } = win);
    } else {
      startH = Math.floor(w.hours.start);
      startM = Math.round((w.hours.start % 1) * 60);
      endH = Math.floor(w.hours.end);
      endM = Math.round((w.hours.end % 1) * 60);
    }

    let cursor = parisWallToUtc(dateYmd, startH, startM);
    const dayEnd = parisWallToUtc(dateYmd, endH, endM);

    while (cursor.getTime() + svc.duration * 60000 <= dayEnd.getTime()) {
      const parts = parisParts(cursor);
      const dowOk = openingHours?.length ? w.days.includes(parts.dow) : parts.dow !== 0 && w.days.includes(parts.dow);
      if (dowOk) {
        const startIso = cursor.toISOString();
        const endAt = new Date(cursor.getTime() + svc.duration * 60000);
        const endIso = endAt.toISOString();
        const openingOk = openingHours?.length
          ? slotWithinOpeningHours(cursor, endAt, openingHours)
          : true;
        const closureOk = closures.length ? !slotOverlapsClosure(cursor, endAt, closures) : true;
        if (
          openingOk &&
          closureOk &&
          isSalonStartSlotBookable(cursor, now, policy)
        ) {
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