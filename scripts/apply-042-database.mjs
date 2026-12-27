/**
 * Applique la migration 042 salon sur la base Supabase (connexion Postgres directe).
 * Évite le SQL Editor (découpage sur les point-virgules).
 *
 * Prérequis dans .env.local (Supabase Connect) :
 *   DIRECT_URL=postgresql://postgres.[ref]:...@aws-....pooler.supabase.com:5432/postgres
 *   ou DATABASE_URL (éviter ?pgbouncer=true / port 6543 pour les migrations)
 *
 * Usage : npm run db:apply-042
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadEnvLocal } from "./load-env-local.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const sqlDir = join(__dir, "..", "supabase", "migrations", "sql_editor");

const FILES = [
  "042_01_ddl.sql",
  "042_02_salon_normalize_phone.sql",
  "042_03_salon_validate_online_slot.sql",
  "042_04_salon_pick_auto_worker.sql",
  "042_05_create_salon_reservation.sql",
  "042_06_assign_salon_reservation.sql",
  "042_07_transition_salon_reservation.sql",
  "042_08_unavailabilities_policies.sql",
  "042_09_list_salon_reminder.sql",
  "042_10_grants.sql",
  "042_11_verif.sql",
];

loadEnvLocal();

function projectRefFromSupabaseUrl(supabaseUrl) {
  try {
    return new URL(supabaseUrl).hostname.split(".")[0];
  } catch {
    return null;
  }
}

function buildDirectUrl() {
  const ref = process.env.SUPABASE_PROJECT_REF ?? projectRefFromSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const password = process.env.SUPABASE_DB_PASSWORD;
  const host =
    process.env.SUPABASE_DB_POOLER_HOST ??
    (ref ? `aws-1-eu-west-1.pooler.supabase.com` : null);
  if (!ref || !password || !host) return null;
  const user = `postgres.${ref}`;
  const enc = encodeURIComponent(password);
  return `postgresql://${user}:${enc}@${host}:5432/postgres`;
}

let url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) url = buildDirectUrl();

if (!url || url.includes("pgbouncer=true") || url.includes(":6543/")) {
  if (url?.includes("pgbouncer=true") || url.includes(":6543/")) {
    console.error("Pour les migrations, utilise DIRECT_URL (pooler session, port 5432), pas le pooler transaction 6543.");
  } else {
    console.error("Connexion Postgres manquante : DIRECT_URL ou SUPABASE_DB_PASSWORD dans .env.local");
  }
  console.error("Supabase → Database → reset password si besoin, puis SUPABASE_DB_PASSWORD=…");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

try {
  await client.connect();
  console.log("Connecté à Postgres.");

  for (const name of FILES) {
    const path = join(sqlDir, name);
    if (!existsSync(path)) {
      console.error("Fichier introuvable:", path);
      process.exit(1);
    }
  }

  for (const name of FILES) {
    const sql = readFileSync(join(sqlDir, name), "utf8");
    console.log(">>>", name);
    await client.query(sql);
  }

  console.log("042 appliquée avec succès.");
} catch (e) {
  console.error(e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}