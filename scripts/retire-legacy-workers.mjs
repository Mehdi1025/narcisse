/**
 * Lot P — script H : retrait legacy lina/t2
 *
 * Simulation par défaut ; --apply pour exécuter.
 *
 *   node scripts/retire-legacy-workers.mjs
 *   node scripts/retire-legacy-workers.mjs --apply
 *   node scripts/retire-legacy-workers.mjs --apply --convert <workerId> --email user@example.com
 *
 * Nécessite .env.local : NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const LEGACY = ["lina", "t2"];

function loadEnv() {
  const path = resolve(process.cwd(), ".env.local");
  if (!existsSync(path)) {
    console.error(".env.local introuvable");
    process.exit(1);
  }
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

function parseArgs() {
  const a = process.argv.slice(2);
  const out = { apply: false, convert: null, email: null };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--apply") out.apply = true;
    if (a[i] === "--convert") out.convert = a[++i];
    if (a[i] === "--email") out.email = a[++i];
  }
  return out;
}

loadEnv();
const args = parseArgs();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !service) process.exit(1);

const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });

async function report(id) {
  const now = new Date().toISOString();
  const { count: rdv } = await db
    .from("reservations")
    .select("id", { count: "exact", head: true })
    .eq("worker_id", id)
    .eq("status", "confirmee")
    .gt("start_at", now);
  const { count: abs } = await db.from("unavailabilities").select("id", { count: "exact", head: true }).eq("worker_id", id);
  const { count: ateliers } = await db.from("workshops").select("id", { count: "exact", head: true }).eq("proposed_by", id);
  const { count: tasks } = await db.from("tasks").select("id", { count: "exact", head: true }).eq("assignee", id);
  const { data: prof } = await db.from("profiles").select("id").eq("worker_id", id);
  console.log(`— ${id}: RDV futurs confirmés=${rdv ?? 0}, absences=${abs ?? 0}, ateliers=${ateliers ?? 0}, tâches assignées=${tasks ?? 0}, profils=${prof?.length ?? 0}`);
}

async function reaffectFuture(id) {
  const now = new Date().toISOString();
  const { data: rows } = await db
    .from("reservations")
    .select("id")
    .eq("worker_id", id)
    .eq("status", "confirmee")
    .gt("start_at", now);
  for (const r of rows ?? []) {
    const note = "Réaffectation automatique (retrait legacy lina/t2).";
    if (!args.apply) {
      console.log(`[sim] reservation ${r.id} → a_affecter`);
      continue;
    }
    await db
      .from("reservations")
      .update({
        status: "a_affecter",
        worker_id: null,
        note: note,
      })
      .eq("id", r.id);
  }
}

async function deleteAuthForLegacy() {
  for (const id of LEGACY) {
    const { data: profs } = await db.from("profiles").select("id, username").eq("worker_id", id);
    for (const p of profs ?? []) {
      console.log(`Auth à supprimer : ${p.username} (${p.id})`);
      if (args.apply) {
        await db.auth.admin.deleteUser(p.id);
        await db.from("profiles").delete().eq("id", p.id);
      }
    }
  }
}

async function deactivateWorker(id) {
  if (!args.apply) {
    console.log(`[sim] workers.update ${id} active=false bookable_online=false`);
    return;
  }
  await db.from("workers").update({ active: false, bookable_online: false, deactivated_at: new Date().toISOString() }).eq("id", id);
}

async function convertLegacy(convertId, email) {
  if (!LEGACY.includes(convertId)) {
    console.error("--convert doit être lina ou t2");
    process.exit(1);
  }
  if (!args.apply) {
    console.log(`[sim] convert ${convertId} → compte ${email}`);
    return;
  }
  const { data: created, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  await db.from("profiles").upsert({
    id: created.user.id,
    role: "employee",
    worker_id: convertId,
    username: email.toLowerCase(),
    display_name: email,
  });
  await db.from("workers").update({ email: email.toLowerCase(), active: true, bookable_online: true }).eq("id", convertId);
  console.log("Converti :", convertId, "→", email);
}

console.log(args.apply ? "Mode APPLY" : "Mode simulation (ajoutez --apply)");

for (const id of LEGACY) {
  await report(id);
}

if (args.convert && args.email) {
  await convertLegacy(args.convert, args.email.trim().toLowerCase());
}

for (const id of LEGACY) {
  await reaffectFuture(id);
  await deactivateWorker(id);
}

await deleteAuthForLegacy();

console.log("Terminé (idempotent si --apply).");