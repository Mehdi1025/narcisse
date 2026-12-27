/**
 * Applique les migrations 046 → 049 sur la base Supabase (prod / staging).
 *
 * Prérequis .env.local : DIRECT_URL ou SUPABASE_DB_PASSWORD (+ NEXT_PUBLIC_SUPABASE_URL)
 *
 * Usage : npm run db:apply-046-049
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadEnvLocal } from "./load-env-local.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const migDir = join(__dir, "..", "supabase", "migrations");

const FILES = [
  "046_settings_services.sql",
  "047_clients_crm.sql",
  "048_salon_management_token.sql",
  "049_salon_finance_entries.sql",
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

let connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) connectionString = buildDirectUrl();

if (!connectionString || connectionString.includes("pgbouncer=true") || connectionString.includes(":6543/")) {
  console.error("Connexion Postgres manquante : DIRECT_URL ou SUPABASE_DB_PASSWORD dans .env.local");
  process.exit(1);
}

let connHost = "(inconnu)";
try {
  connHost = new URL(connectionString.replace(/^postgresql:/, "http:")).hostname;
} catch {
  /* ignore */
}

const supabaseRef = projectRefFromSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);

for (const name of FILES) {
  const path = join(migDir, name);
  if (!existsSync(path)) {
    console.error("Fichier introuvable:", path);
    process.exit(1);
  }
}

const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false },
});

client.on("notice", (msg) => {
  const sev = msg.severity ?? "NOTICE";
  console.warn(`[Postgres ${sev}] ${msg.message}`);
});

try {
  await client.connect();

  const ident = await client.query(`select current_database() as db, current_user as usr`);
  console.log("\n── Connexion ──");
  console.log("  NEXT_PUBLIC_SUPABASE_URL ref :", supabaseRef ?? "(non lu)");
  console.log("  Hôte Postgres :", connHost);
  console.log("  current_database() :", ident.rows[0].db);
  console.log("  current_user :", ident.rows[0].usr);

  for (const name of FILES) {
    const sql = readFileSync(join(migDir, name), "utf8");
    console.log("\n>>>", name);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
    console.log(name, "appliquée avec succès.");
  }

  console.log("\n046 → 049 appliquées avec succès.");
} catch (e) {
  console.error("\nÉchec :", e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}