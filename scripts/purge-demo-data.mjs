/**
 * Purge des données de démo en prod (catalogue, services, admin, prestataires admin conservés).
 *
 * Prérequis .env.local : DIRECT_URL ou SUPABASE_DB_PASSWORD (+ NEXT_PUBLIC_SUPABASE_URL)
 * Pour l’étape Auth (lina/t2) après COMMIT : SUPABASE_SERVICE_ROLE_KEY
 *
 *   npm run db:purge-demo              # simulation (ROLLBACK)
 *   npm run db:purge-demo -- --apply     # COMMIT + suppression Auth legacy
 */
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { loadEnvLocal } from "./load-env-local.mjs";

const LEGACY_WORKERS = ["lina", "t2"];

loadEnvLocal();

function projectRefFromSupabaseUrl(supabaseUrl) {
  try {
    return new URL(supabaseUrl).hostname.split(".")[0];
  } catch {
    return null;
  }
}

function buildDirectUrl() {
  const ref =
    process.env.SUPABASE_PROJECT_REF ?? projectRefFromSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const password = process.env.SUPABASE_DB_PASSWORD;
  const host =
    process.env.SUPABASE_DB_POOLER_HOST ?? (ref ? `aws-1-eu-west-1.pooler.supabase.com` : null);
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

const apply = process.argv.includes("--apply");

function hr(title) {
  console.log(`\n── ${title} ──`);
}

async function countWhere(client, table, whereSql = "", params = []) {
  const w = whereSql ? ` where ${whereSql}` : "";
  const { rows } = await client.query(`select count(*)::int as n from public.${table}${w}`, params);
  return rows[0].n;
}

async function deleteAndReport(client, table, whereSql = "", params = []) {
  const n = await countWhere(client, table, whereSql, params);
  const w = whereSql ? ` where ${whereSql}` : "";
  console.log(`  ${table}${w ? ` (${whereSql})` : ""} : ${n} ligne(s)`);
  if (n > 0) {
    await client.query(`delete from public.${table}${w}`, params);
  }
  return n;
}

async function fetchProductStock(client) {
  const { rows } = await client.query(`
    select id, slug, name, stock_on_hand, stock_reserved
    from public.products
    order by sort_order nulls last, slug, name
  `);
  return rows;
}

function printStock(label, rows) {
  console.log(label);
  if (!rows.length) {
    console.log("  (aucun produit)");
    return;
  }
  for (const r of rows) {
    console.log(
      `  ${r.slug ?? r.name} — on_hand=${r.stock_on_hand} reserved=${r.stock_reserved}`,
    );
  }
}

const INVENTAIRE_NOTE = "Stock de départ après purge des données de démo";

/** Stock cible = physique actuel moins l’effet des mouvements liés aux commandes (ventes test). */
async function computeNewStockTargets(client) {
  const { rows } = await client.query(`
    select
      p.id,
      p.slug,
      p.name,
      p.stock_on_hand,
      coalesce(sum(m.delta) filter (where m.order_id is not null), 0)::int as order_delta_sum
    from public.products p
    left join public.stock_movements m on m.product_id = p.id
    group by p.id, p.slug, p.name, p.stock_on_hand
    order by p.slug, p.name
  `);
  return rows.map((r) => ({
    ...r,
    nouveau_stock: r.stock_on_hand - r.order_delta_sum,
  }));
}

async function assertStockLedger(client) {
  const { rows } = await client.query(`
    select
      p.id,
      p.slug,
      p.name,
      p.stock_on_hand,
      p.stock_reserved,
      coalesce(sum(m.delta), 0)::int as sum_delta
    from public.products p
    left join public.stock_movements m on m.product_id = p.id
    group by p.id, p.slug, p.name, p.stock_on_hand, p.stock_reserved
    order by p.slug, p.name
  `);
  for (const r of rows) {
    if (r.stock_reserved !== 0) {
      throw new Error(`Contrôle stock : ${r.slug ?? r.name} stock_reserved=${r.stock_reserved} (attendu 0)`);
    }
    if (r.stock_on_hand !== r.sum_delta) {
      throw new Error(
        `Contrôle stock : ${r.slug ?? r.name} on_hand=${r.stock_on_hand} ≠ somme mouvements=${r.sum_delta}`,
      );
    }
  }
}

async function assertEndState(client, baseline) {
  const checks = [
    ["reservations", "reservations"],
    ["clients", "clients"],
    ["shop_orders", "shop_orders"],
    ["workshops", "workshops"],
  ];
  for (const [, table] of checks) {
    const n = await countWhere(client, table);
    if (n !== 0) throw new Error(`Contrôle final : ${table} doit être vide (${n} restante(s))`);
  }
  const legacyWorkers = await countWhere(client, "workers", "id = any($1)", [LEGACY_WORKERS]);
  if (legacyWorkers !== 0) {
    throw new Error(`Contrôle final : workers lina/t2 encore présents (${legacyWorkers})`);
  }
  const adminN = await countWhere(client, "profiles", "role = 'admin'");
  if (adminN < baseline.adminCount) {
    throw new Error(`Contrôle final : compte admin manquant (profiles admin=${adminN}, attendu ≥${baseline.adminCount})`);
  }
  const prodN = await countWhere(client, "products");
  if (prodN !== baseline.productCount) {
    throw new Error(
      `Contrôle final : nombre de produits ${prodN} ≠ ${baseline.productCount} (catalogue inchangé)`,
    );
  }
}

const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false },
});

/** Profils Auth à supprimer après COMMIT (lina/t2). */
let legacyAuthTargets = [];
let legacyWorkersPresent = 0;

try {
  await client.connect();
  const { rows: who } = await client.query("select current_user");
  console.log("Connecté à Postgres (current_user =", who[0].current_user + ").");
  console.log(apply ? "Mode APPLY (COMMIT si OK)" : "Mode simulation (ROLLBACK en fin de transaction)");

  const stockBefore = await fetchProductStock(client);
  hr("Stock produits — avant");
  printStock("", stockBefore);

  const baseline = {
    adminCount: await countWhere(client, "profiles", "role = 'admin'"),
    productCount: await countWhere(client, "products"),
  };
  console.log(`\nRéférence : ${baseline.adminCount} profil(s) admin, ${baseline.productCount} produit(s).`);

  const { rows: legacyProfiles } = await client.query(
    `select id, username, worker_id from public.profiles where worker_id = any($1)`,
    [LEGACY_WORKERS],
  );
  legacyWorkersPresent = await countWhere(client, "workers", "id = any($1)", [LEGACY_WORKERS]);
  legacyAuthTargets = legacyProfiles.map((p) => ({
    id: p.id,
    username: p.username,
    worker_id: p.worker_id,
  }));

  await client.query("BEGIN");

  try {
    hr("1. Salon");
    await deleteAndReport(client, "reservations");
    await deleteAndReport(client, "clients");
    await deleteAndReport(client, "unavailabilities");

    hr("2. Notifications, journal, tâches");
    await deleteAndReport(client, "notifications");
    await deleteAndReport(client, "activity_log");
    await deleteAndReport(client, "tasks");

    hr("3. Ateliers");
    await deleteAndReport(client, "workshop_registrations");
    await deleteAndReport(client, "workshops");

    hr("4. Boutique — (a) stock cible (annule ventes test)");
    const stockTargets = await computeNewStockTargets(client);
    for (const p of stockTargets) {
      const detail =
        p.order_delta_sum !== 0
          ? `on_hand=${p.stock_on_hand} − order_Δ=${p.order_delta_sum} → ${p.nouveau_stock}`
          : `on_hand=${p.stock_on_hand} → ${p.nouveau_stock}`;
      console.log(`  ${p.slug ?? p.name} : ${detail}`);
      if (p.nouveau_stock < 0) {
        throw new Error(`Stock cible négatif pour ${p.slug ?? p.name} (${p.nouveau_stock})`);
      }
    }

    hr("4. Boutique — (b) commandes & réservations stock");
    await deleteAndReport(client, "stock_reservations");
    await deleteAndReport(client, "shop_order_lines");
    await deleteAndReport(client, "shop_orders");

    hr("4. Boutique — (c) journal stock + produits");
    const nMov = await deleteAndReport(client, "stock_movements");
    console.log(`  Réinsertion inventaire pour ${stockTargets.length} produit(s).`);
    for (const p of stockTargets) {
      if (p.nouveau_stock > 0) {
        await client.query(
          `insert into public.stock_movements (product_id, delta, reason, order_id, note)
           values ($1, $2, 'inventaire', null, $3)`,
          [p.id, p.nouveau_stock, INVENTAIRE_NOTE],
        );
      }
      await client.query(
        `update public.products set stock_reserved = 0, stock_on_hand = $2 where id = $1`,
        [p.id, p.nouveau_stock],
      );
      console.log(
        `  ${p.slug ?? p.name} → reserved=0, on_hand=${p.nouveau_stock}` +
          (p.nouveau_stock > 0 ? `, mouvement inventaire +${p.nouveau_stock}` : " (pas de mouvement si 0)"),
      );
    }

    hr("5. Rate limits");
    await deleteAndReport(client, "api_rate_limits");

    hr("6. Workers legacy lina / t2");
    if (legacyProfiles.length) {
      await deleteAndReport(client, "profiles", "worker_id = any($1)", [LEGACY_WORKERS]);
    } else {
      console.log("  profiles (worker lina/t2) : 0 ligne(s)");
    }
    if (legacyWorkersPresent > 0) {
      await deleteAndReport(client, "workers", "id = any($1)", [LEGACY_WORKERS]);
    } else {
      console.log("  workers (lina/t2) : 0 ligne(s)");
    }

    hr("Contrôles finaux (avant COMMIT)");
    await assertEndState(client, baseline);
    await assertStockLedger(client);
    console.log(
      "  OK : réservations/clients/commandes/ateliers vides ; pas de lina/t2 ; admin et catalogue intacts ; stock = journal.",
    );

    const stockAfter = await fetchProductStock(client);
    hr("Stock produits — après (dans la transaction)");
    printStock("", stockAfter);

    if (apply) {
      await client.query("COMMIT");
      console.log("\nTransaction COMMIT.");
    } else {
      await client.query("ROLLBACK");
      console.log("\nTransaction ROLLBACK (simulation — aucune donnée modifiée).");
    }
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
} catch (e) {
  console.error("\nÉchec :", e.message ?? e);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}

if (apply) {
  hr("Auth Supabase — lina / t2 (après COMMIT)");
  if (!legacyAuthTargets.length && legacyWorkersPresent === 0) {
    console.log(
      "Aucun profil worker lina/t2 ni ligne workers lina/t2 avant purge —",
    );
    console.log(
      "retire-legacy-workers.mjs --apply a probablement déjà tourné : rien à faire côté Auth.",
    );
  } else if (!legacyAuthTargets.length) {
    console.log("Aucun profil lina/t2 à supprimer dans Auth (déjà absent).");
  } else {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !service) {
      console.error("SUPABASE_SERVICE_ROLE_KEY manquante — suppression Auth non effectuée.");
      for (const t of legacyAuthTargets) {
        console.error(`  À supprimer manuellement : ${t.username} (${t.id})`);
      }
      process.exit(1);
    }
    const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });
    for (const t of legacyAuthTargets) {
      const { error } = await db.auth.admin.deleteUser(t.id);
      if (error) {
        console.error(`  Échec deleteUser ${t.username} (${t.id}) :`, error.message);
      } else {
        console.log(`  Auth supprimé : ${t.username} (${t.id}), worker ${t.worker_id}`);
      }
    }
  }
  console.log("\nPurge terminée (--apply).");
}