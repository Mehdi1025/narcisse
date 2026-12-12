import type { WorkshopRegistrationTableRow } from "@/lib/supabase/database.types";

function csvCell(value: string): string {
  if (/[;"\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function row(values: string[]): string {
  return `${values.map(csvCell).join(";")}\r\n`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "registered":
      return "Inscrit·e";
    case "waitlist":
      return "Liste d'attente";
    case "attended":
      return "Présent·e";
    case "cancelled":
      return "Annulée";
    case "pending_payment":
      return "Paiement en cours";
    default:
      return status;
  }
}

export function buildWorkshopRegistrationsCsv(
  workshopTitle: string,
  registrations: WorkshopRegistrationTableRow[],
): string {
  const sorted = [...registrations].sort((a, b) => {
    const rank = (s: string) => {
      if (s === "attended" || s === "registered") return 0;
      if (s === "waitlist") return 1;
      if (s === "pending_payment") return 2;
      return 3;
    };
    const d = rank(a.status) - rank(b.status);
    if (d !== 0) return d;
    if (a.waitlist_position != null && b.waitlist_position != null) {
      return a.waitlist_position - b.waitlist_position;
    }
    return a.created_at.localeCompare(b.created_at);
  });

  const lines = [
    row(["Atelier", workshopTitle]),
    row([]),
    row([
      "Nom",
      "Email",
      "Téléphone",
      "Statut",
      "Position attente",
      "Présent",
      "Payé",
      "Inscrit le",
    ]),
  ];

  for (const r of sorted) {
    lines.push(
      row([
        r.full_name,
        r.email,
        r.phone ?? "",
        statusLabel(r.status),
        r.waitlist_position != null ? String(r.waitlist_position) : "",
        r.status === "attended" ? "Oui" : "Non",
        r.paid_at ? "Oui" : "Non",
        new Date(r.created_at).toLocaleString("fr-FR"),
      ]),
    );
  }

  return `\uFEFF${lines.join("")}`;
}

export function workshopRegistrationsCsvFilename(title: string, startsAt: string): string {
  const day = startsAt.slice(0, 10);
  const base = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 48);
  return `atelier-${base || "export"}-${day}.csv`;
}