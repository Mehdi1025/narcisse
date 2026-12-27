export type ReservationStatus =
  | "a_affecter"
  | "confirmee"
  | "en_cours"
  | "terminee"
  | "annulee"
  | "absence";

type Role = "admin" | "employee";

const ADMIN: Partial<Record<ReservationStatus, ReservationStatus[]>> = {
  confirmee: ["en_cours", "annulee", "absence"],
  en_cours: ["terminee"],
  a_affecter: ["annulee"],
};

const EMPLOYEE: Partial<Record<ReservationStatus, ReservationStatus[]>> = {
  confirmee: ["en_cours", "absence"],
  en_cours: ["terminee"],
};

export function canSalonStatusTransition(
  role: Role,
  from: ReservationStatus,
  to: ReservationStatus,
  opts: { ownsReservation?: boolean; hasWorker: boolean },
): boolean {
  if (to === "confirmee") return false;
  if ((to === "en_cours" || to === "absence" || to === "terminee") && !opts.hasWorker) return false;

  const allowed =
    role === "admin"
      ? ADMIN[from]
      : opts.ownsReservation
        ? EMPLOYEE[from]
        : undefined;
  if (!allowed) return false;
  return allowed.includes(to);
}