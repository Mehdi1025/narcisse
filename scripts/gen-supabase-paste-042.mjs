import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase", "migrations", "sql_editor");

function stripComments(sql) {
  return sql.replace(/^--[^\n]*\n/gm, "").trim();
}

function toAtAt(sql) {
  return stripComments(sql).replace(/;/g, "@@");
}

function wrapOneRun(label, innerAtAt) {
  return `-- SUPABASE tout le fichier Ctrl+A puis Run (un point-virgule seulement a la toute fin)
do $${label}$
begin
  execute replace($stmt$
${innerAtAt}
$stmt$, '@@', chr(59))
end
$${label}$;`;
}

const singles = [
  ["042_03_salon_validate_online_slot.sql", "paste03"],
  ["042_05_create_salon_reservation.sql", "paste05"],
  ["042_06_assign_salon_reservation.sql", "paste06"],
  ["042_07_transition_salon_reservation.sql", "paste07"],
];

for (const [file, label] of singles) {
  const inner = toAtAt(fs.readFileSync(path.join(dir, file), "utf8"));
  const out = wrapOneRun(label, inner);
  const outName = file.replace(".sql", "_PASTE_SUPABASE.sql");
  fs.writeFileSync(path.join(dir, outName), out);
  console.log(outName, "semicolons:", (out.match(/;/g) ?? []).length);
}

const combinedInner = singles
  .map(([file]) => toAtAt(fs.readFileSync(path.join(dir, file), "utf8")))
  .join("\n\n");

const combined = wrapOneRun("pastefns034567", combinedInner);
const combinedPath = path.join(dir, "042_03_05_06_07_SUPABASE_ONE_RUN.sql");
fs.writeFileSync(combinedPath, combined);
console.log("042_03_05_06_07_SUPABASE_ONE_RUN.sql", "semicolons:", (combined.match(/;/g) ?? []).length);