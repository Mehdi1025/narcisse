/**
 * Remplace l’e-mail Auth du compte admin par ADMIN_LOGIN_EMAIL (ou --email).
 *
 * Prérequis .env.local : NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * ADMIN_LOGIN_EMAIL (adresse cible)
 *
 *   node scripts/set-admin-email.mjs           # simulation
 *   node scripts/set-admin-email.mjs --apply
 *   node scripts/set-admin-email.mjs --email user@example.com --apply
 */
import { createClient } from "@supabase/supabase-js";
import { loadEnvLocal } from "./load-env-local.mjs";

loadEnvLocal();

const apply = process.argv.includes("--apply");

function parseEmailArg() {
  const i = process.argv.indexOf("--email");
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1].trim();
  return process.env.ADMIN_LOGIN_EMAIL?.trim() ?? "";
}

const newEmail = parseEmailArg().toLowerCase();
if (!newEmail || !newEmail.includes("@")) {
  console.error("E-mail cible manquant : ADMIN_LOGIN_EMAIL dans .env.local ou --email …");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !service) {
  console.error("NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquant");
  process.exit(1);
}

const db = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });

const { data: prof, error: profErr } = await db
  .from("profiles")
  .select("id, username, display_name, role")
  .eq("role", "admin")
  .maybeSingle();

if (profErr) {
  console.error(profErr.message);
  process.exit(1);
}
if (!prof) {
  console.error("Aucun profil role=admin dans public.profiles");
  process.exit(1);
}

const { data: userData, error: userErr } = await db.auth.admin.getUserById(prof.id);
if (userErr || !userData?.user) {
  console.error(userErr?.message ?? "Utilisateur Auth introuvable pour le profil admin");
  process.exit(1);
}

const currentEmail = userData.user.email ?? "(vide)";

console.log(apply ? "Mode APPLY" : "Mode simulation (ajoutez --apply)");
console.log("Profil admin :", prof.id, "—", prof.display_name);
console.log("E-mail Auth actuel :", currentEmail);
console.log("Nouvel e-mail :", newEmail);
console.log("profiles.username actuel :", prof.username);

if (currentEmail.toLowerCase() === newEmail) {
  console.log("Déjà à jour — rien à faire.");
  process.exit(0);
}

if (!apply) {
  console.log("\n[sim] auth.admin.updateUserById(..., { email, email_confirm: true })");
  console.log("[sim] profiles.update username →", newEmail);
  process.exit(0);
}

const { error: updateErr } = await db.auth.admin.updateUserById(prof.id, {
  email: newEmail,
  email_confirm: true,
});

if (updateErr) {
  console.error("updateUserById :", updateErr.message);
  process.exit(1);
}

const { error: profileErr } = await db.from("profiles").update({ username: newEmail }).eq("id", prof.id);

if (profileErr) {
  console.error("profiles.username non mis à jour :", profileErr.message);
  console.error("Auth a été modifié — alignez profiles.username manuellement.");
  process.exit(1);
}

console.log("E-mail admin mis à jour (Auth confirmé + profiles.username).");