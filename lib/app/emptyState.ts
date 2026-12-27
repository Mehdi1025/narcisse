import type { AppState } from "./types";

export const STATE_VERSION = 6;

export function createEmptyAppState(): AppState {
  return {
    version: STATE_VERSION,
    services: [],
    workers: [],
    clients: [],
    reservations: [],
    tasks: [],
    unavailabilities: [],
    notifications: [],
    log: [],
  };
}