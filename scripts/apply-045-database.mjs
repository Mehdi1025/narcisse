/**
 * Applique la migration 045_grants_service_role.sql sur la base Supabase.
 *
 * Prérequis .env.local : DIRECT_URL ou SUPABASE_DB_PASSWORD (+ NEXT_PUBLIC_SUPABASE_URL)
 *
 * Usage : npm run db:apply-045
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { loadEnvLocal } from "./load-env-local.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const migDir = join(__dir, "..", "supabase", "migrations");
const FILE = "045_grants_service_role.sql";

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
const sqlPath = join(migDir, FILE);
if (!existsSync(sqlPath)) {
  console.error("Fichier introuvable:", sqlPath);
  process.exit(1);
}

const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false },
});

client.on("notice", (msg) => {
  const sev = msg.severity ?? "NOTICE";
  console.warn(`[Postgres ${sev}] ${msg.message}`);
});

async function printPrivileges() {
  const { rows } = await client.query(`
    select c.relname,
      has_table_privilege('service_role', c.oid, 'SELECT') as sel,
      has_table_privilege('service_role', c.oid, 'INSERT') as ins,
      has_table_privilege('service_role', c.oid, 'UPDATE') as upd,
      has_table_privilege('service_role', c.oid, 'DELETE') as del
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname in ('workers', 'workshops')
    order by 1
  `);
  console.log("\n── has_table_privilege(service_role) ──");
  for (const r of rows) {
    console.log(
      `  ${r.relname}: SELECT=${r.sel} INSERT=${r.ins} UPDATE=${r.upd} DELETE=${r.del}`,
    );
  }
}

async function apiInsertProbe() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.warn("SUPABASE_SERVICE_ROLE_KEY absente — INSERT API non testé.");
    return;
  }
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await db
    .from("workers")
    .insert({
      name: "_grant_probe",
      first_name: "Probe",
      last_name: "045",
      initials: "P",
      work_days: [1, 2, 3, 4, 5, 6],
      hours_start: 9,
      hours_end: 18,
      service_ids: [],
      skills: [],
      active: false,
      bookable_online: false,
    })
    .select("id")
    .single();
  if (error) {
    console.error("INSERT API service_role :", error.message);
    return;
  }
  console.log("INSERT API service_role : OK (id=" + data.id + ")");
  const { error: delErr } = await db.from("workers").delete().eq("id", data.id);
  if (delErr) console.error("DELETE probe :", delErr.message);
  else console.log("DELETE probe : OK");
}

try {
  await client.connect();

  const ident = await client.query(`select current_database() as db, current_user as usr`);
  console.log("\n── Connexion ──");
  console.log("  NEXT_PUBLIC_SUPABASE_URL ref :", supabaseRef ?? "(non lu)");
  console.log("  Hôte Postgres :", connHost);
  console.log("  current_database() :", ident.rows[0].db);
  console.log("  current_user :", ident.rows[0].usr);

  console.log("\n── Avant 045 ──");
  await printPrivileges();

  const sql = readFileSync(sqlPath, "utf8");
  console.log("\n>>>", FILE);
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
  console.log("045 appliquée avec succès.");

  console.log("\n── Après 045 ──");
  await printPrivileges();
  await apiInsertProbe();
} catch (e) {
  console.error("\nÉchec :", e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}