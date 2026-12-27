/**
 * Applique toutes les migrations numérotées (001→…) puis sql_tests associés.
 *
 *   npm run db:apply-migrations-local
 *   npm run db:apply-migrations-local -- --embedded
 *
 * Prérequis : reproduit les droits prod (045 + grants historiques, pas de default priv anon/auth).
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import EmbeddedPostgres from "embedded-postgres";

const __dir = dirname(fileURLToPath(import.meta.url));
const useEmbedded = process.argv.includes("--embedded") || process.env.USE_EMBEDDED_PG === "1";
const migDir = join(__dir, "..", "supabase", "migrations");
const testDir = join(migDir, "sql_tests");
const bootstrap = join(__dir, "local-postgres-bootstrap.sql");

const SKIP_CRON_BLOCK = "020_pg_cron_release_stock.sql";

function sortedMigrations() {
  return readdirSync(migDir)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function readMigration(name) {
  let sql = readFileSync(join(migDir, name), "utf8");
  if (name === SKIP_CRON_BLOCK) {
    const cut = sql.indexOf("do $do$");
    if (cut > 0) sql = sql.slice(0, cut);
  }
  return sql;
}

function sqlTestsAfter(migrationFile) {
  const prefix = migrationFile.slice(0, 3);
  if (!existsSync(testDir)) return [];
  return readdirSync(testDir)
    .filter((f) => f.startsWith(prefix + "_") && f.endsWith(".sql"))
    .sort();
}

let embedded;
let url = process.env.LOCAL_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5433/postgres";

if (useEmbedded) {
  const dataDir = join(process.cwd(), "data", "db");
  try {
    const { rmSync } = await import("node:fs");
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  embedded = new EmbeddedPostgres({
    port: 5454,
    user: "postgres",
    password: "postgres",
    database: "postgres",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });
  await embedded.initialise();
  await embedded.start();
  url = `postgresql://postgres:postgres@127.0.0.1:5454/postgres`;
  console.log("Postgres embarqué : port 5454");
}

const client = new pg.Client({ connectionString: url });

try {
  await client.connect();
  console.log("Connecté :", url.replace(/:[^:@/]+@/, ":****@"));

  if (existsSync(bootstrap)) {
    console.log(">>> bootstrap");
    await client.query(readFileSync(bootstrap, "utf8"));
  }

  for (const name of sortedMigrations()) {
    console.log(">>>", name);
    await client.query(readMigration(name));

    for (const testFile of sqlTestsAfter(name)) {
      const path = join(testDir, testFile);
      console.log("    sql_test", testFile);
      let sql = readFileSync(path, "utf8");
      sql = sql.replace(/^\\set ON_ERROR_STOP on\s*/m, "");
      await client.query(sql);
    }

    if (name === "050_expenses_charges.sql") {
      console.log(">>> replay (idempotence)", name);
      await client.query(readMigration(name));
    }
  }

  console.log("Migrations + sql_tests OK.");
} catch (e) {
  console.error(e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
  if (embedded) await embedded.stop().catch(() => {});
}