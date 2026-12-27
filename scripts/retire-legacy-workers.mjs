/**
 * Lot P — script H : retrait legacy lina/t2
 *
 * Simulation par défaut ; --apply pour exécuter.
 *
 *   node scripts/retire-legacy-workers.mjs
 *   node scripts/retire-legacy-workers.mjs --apply
 *   node scripts/retire-legacy-workers.mjs --apply --convert lina --email user@example.com
 *
 * Nécessite .env.local : NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, EMAIL_FROM
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

const LEGACY = ["lina", "t2"];
const NOTE_APPEND = "Réaffectation automatique (retrait legacy lina/t2).";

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

function buildConfirmUrl(tokenHash, type) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const q = new URLSearchParams({
    token_hash: tokenHash,
    type,
    next: "/compte/mot-de-passe",
  });
  return `${site}/auth/confirm?${q.toString()}`;
}

async function sendInviteEmail(to, confirmUrl, displayName) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    console.warn("RESEND_API_KEY ou EMAIL_FROM absent — e-mail non envoyé");
    return false;
  }
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from,
    to,
    subject: "Invitation — espace prestataire Narcisse",
    text: `Bonjour ${displayName},\n\nDéfinissez votre mot de passe : ${confirmUrl}\n`,
    html: `<p>Bonjour ${displayName},</p><p><a href="${confirmUrl}">Définir mon mot de passe</a></p>`,
  });
  if (error) {
    console.error("Resend:", error.message);
    return false;
  }
  return true;
}

loadEnv();
const args = parseArgs();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !service) process.exit(1);

const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });

function legacyLoopIds() {
  return LEGACY.filter((id) => id !== args.convert);
}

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

async function deleteProfilesForWorker(id) {
  const { data: profs } = await db.from("profiles").select("id, username").eq("worker_id", id);
  for (const p of profs ?? []) {
    console.log(`Suppression profil/Auth : ${p.username} (${p.id})`);
    if (args.apply) {
      await db.auth.admin.deleteUser(p.id);
      await db.from("profiles").delete().eq("id", p.id);
    }
  }
}

async function reaffectFuture(id) {
  const now = new Date().toISOString();
  const { data: rows } = await db
    .from("reservations")
    .select("id, note")
    .eq("worker_id", id)
    .eq("status", "confirmee")
    .gt("start_at", now);
  for (const r of rows ?? []) {
    if (!args.apply) {
      console.log(`[sim] reservation ${r.id} → a_affecter (+ note)`);
      continue;
    }
    const note = r.note?.trim() ? `${r.note.trim()}\n${NOTE_APPEND}` : NOTE_APPEND;
    await db
      .from("reservations")
      .update({
        status: "a_affecter",
        worker_id: null,
        note,
      })
      .eq("id", r.id);
  }
}

async function deleteAuthForLegacy(ids) {
  for (const id of ids) {
    await deleteProfilesForWorker(id);
  }
}

async function deactivateWorker(id) {
  if (!args.apply) {
    console.log(`[sim] workers.update ${id} active=false bookable_online=false`);
    return;
  }
  await db
    .from("workers")
    .update({ active: false, bookable_online: false, deactivated_at: new Date().toISOString() })
    .eq("id", id);
}

async function convertLegacy(convertId, email) {
  if (!LEGACY.includes(convertId)) {
    console.error("--convert doit être lina ou t2");
    process.exit(1);
  }
  const normalized = email.trim().toLowerCase();
  const { data: worker } = await db.from("workers").select("first_name, last_name, name").eq("id", convertId).maybeSingle();
  const displayName = worker
    ? [worker.first_name, worker.last_name].filter(Boolean).join(" ") || worker.name
    : convertId;

  if (!args.apply) {
    console.log(`[sim] convert ${convertId} → ${normalized} (suppression anciens profils puis invitation)`);
    return;
  }

  await deleteProfilesForWorker(convertId);

  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  const { data: linkData, error: linkErr } = await db.auth.admin.generateLink({
    type: "invite",
    email: normalized,
    options: { redirectTo: `${site}/compte/mot-de-passe` },
  });
  if (linkErr || !linkData?.properties?.hashed_token || !linkData.user) {
    throw new Error(linkErr?.message ?? "generateLink invite impossible");
  }

  const confirmUrl = buildConfirmUrl(linkData.properties.hashed_token, "invite");
  const sent = await sendInviteEmail(normalized, confirmUrl, displayName);
  if (!sent) {
    await db.auth.admin.deleteUser(linkData.user.id);
    throw new Error("Envoi e-mail invitation échoué — compte Auth annulé");
  }

  await db.from("profiles").upsert({
    id: linkData.user.id,
    role: "employee",
    worker_id: convertId,
    username: normalized,
    display_name: displayName,
  });
  await db
    .from("workers")
    .update({ email: normalized, active: true, bookable_online: true, deactivated_at: null })
    .eq("id", convertId);
  console.log("Converti :", convertId, "→", normalized);
}

console.log(args.apply ? "Mode APPLY" : "Mode simulation (ajoutez --apply)");
if (args.convert) console.log("Exclusion boucle legacy pour :", args.convert);

for (const id of LEGACY) {
  await report(id);
}

if (args.convert && args.email) {
  await convertLegacy(args.convert, args.email);
}

const loopIds = legacyLoopIds();
for (const id of loopIds) {
  await reaffectFuture(id);
  await deactivateWorker(id);
}

await deleteAuthForLegacy(loopIds);

console.log("Terminé (idempotent si --apply).");