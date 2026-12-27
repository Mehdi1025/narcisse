/**
 * Lot P — désactive les workers legacy `lina` / `t2` et retire leur réservabilité en ligne.
 *
 * Usage (après migrations 043/044) :
 *   node scripts/retire-legacy-workers.mjs
 *   node scripts/retire-legacy-workers.mjs --dry-run
 *
 * Nécessite .env.local : NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * Ne supprime pas les lignes (historique réservations) : `active=false`, `bookable_online=false`.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const LEGACY_IDS = ["lina", "t2"];

function loadEnv() {
  const path = resolve(process.cwd(), ".env.local");
  if (!existsSync(path)) {
    console.error("Fichier .env.local introuvable");
    process.exit(1);
  }
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

loadEnv();
const dryRun = process.argv.includes("--dry-run");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !service) {
  console.error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requis");
  process.exit(1);
}

const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });

for (const id of LEGACY_IDS) {
  if (dryRun) {
    console.log(`[dry-run] workers.update id=${id} active=false bookable_online=false`);
    continue;
  }
  const { error } = await db.from("workers").update({ active: false, bookable_online: false }).eq("id", id);
  if (error) console.error(id, error.message);
  else console.log("Désactivé :", id);
}

console.log(dryRun ? "Dry-run terminé." : "Terminé.");