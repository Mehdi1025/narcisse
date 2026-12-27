/**
 * Applique toutes les migrations (001→044) sur Postgres local, puis vérifie 043/044.
 *
 * Prérequis : Postgres local (ex. Docker)
 *   docker run -d --name narcisse-pg-test -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:16
 *
 * Usage :
 *   LOCAL_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres npm run db:apply-043-044-local
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import EmbeddedPostgres from "embedded-postgres";

const __dir = dirname(fileURLToPath(import.meta.url));
const useEmbedded = process.argv.includes("--embedded") || process.env.USE_EMBEDDED_PG === "1";
const migDir = join(__dir, "..", "supabase", "migrations");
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

let embedded;
let url = process.env.LOCAL_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5433/postgres";

if (useEmbedded) {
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
  console.log("Postgres embarqué démarré sur le port 5454");
}

const client = new pg.Client({ connectionString: url });

try {
  await client.connect();
  console.log("Connecté :", url.replace(/:[^:@/]+@/, ":****@"));

  if (existsSync(bootstrap)) {
    console.log(">>> bootstrap roles");
    await client.query(readFileSync(bootstrap, "utf8"));
  }

  for (const name of sortedMigrations()) {
    console.log(">>>", name);
    await client.query(readMigration(name));
  }

  const { rows } = await client.query(
    `select id from public.workers limit 1`,
  );
  console.log("workers sample:", rows[0]?.id ?? "(empty)");

  const ins = await client.query(
    `insert into public.workers (name, first_name, last_name, initials, work_days, hours_start, hours_end, service_ids)
     values ('Test P', 'Test', 'P', 'TP', '{1,2,3,4,5}', 9, 18, '{}')
     returning id`,
  );
  const newId = ins.rows[0].id;
  await client.query(`delete from public.workers where id = $1`, [newId]);
  console.log("OK création prestataire uuid:", newId);

  console.log("Migrations 001–044 appliquées avec succès.");
} catch (e) {
  console.error(e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
  if (embedded) await embedded.stop().catch(() => {});
}