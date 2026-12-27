/**
 * Applique les migrations 043 puis 044 sur la base Supabase (prod / staging).
 *
 * Prérequis .env.local : DIRECT_URL ou SUPABASE_DB_PASSWORD (+ PROJECT_REF)
 *
 * Usage : npm run db:apply-043-044
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadEnvLocal } from "./load-env-local.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const migDir = join(__dir, "..", "supabase", "migrations");
const precoPath = join(__dir, "..", "supabase", "migrations", "sql_editor", "042_00_preco_chevauchements.sql");

const FILES = ["043_admin_prestataires.sql", "044_salon_prestataires_n.sql"];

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
  console.error("Connexion Postgres manquante : DIRECT_URL ou SUPABASE_DB_PASSWORD dans .env.local");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

try {
  await client.connect();
  console.log("Connecté à Postgres.");

  if (existsSync(precoPath)) {
    const preco = readFileSync(precoPath, "utf8");
    console.log("\n── Pré-contrôle chevauchements (null = OK) ──");
    console.log(preco.trim());
    const { rows } = await client.query(preco);
    const val = rows[0]?.chevauchements ?? null;
    console.log("Résultat :", val ?? "null");
    if (val) {
      console.error("Chevauchements détectés — corrigez avant d'appliquer 043/044.");
      process.exit(1);
    }
    console.log("");
  }

  for (const name of FILES) {
    const path = join(migDir, name);
    if (!existsSync(path)) {
      console.error("Fichier introuvable:", path);
      process.exit(1);
    }
  }

  for (const name of FILES) {
    const sql = readFileSync(join(migDir, name), "utf8");
    console.log(">>>", name);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
  }

  console.log("043 et 044 appliquées avec succès.");
} catch (e) {
  console.error(e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}