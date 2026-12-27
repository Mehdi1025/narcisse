const PARIS = "Europe/Paris";

export function formatParisDateTime(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("fr-FR", { timeZone: PARIS, year: "numeric", month: "2-digit", day: "2-digit" });
  const time = d.toLocaleTimeString("fr-FR", { timeZone: PARIS, hour: "2-digit", minute: "2-digit" });
  return `${date} ${time}`;
}

export function formatEuroCsv(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export function csvCell(v: string): string {
  if (/[;\n"]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}