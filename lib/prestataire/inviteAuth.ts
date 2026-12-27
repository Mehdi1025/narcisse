import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAuthConfirmUrl, siteOrigin } from "@/lib/auth/buildAuthConfirmUrl";
import { sendPrestataireInviteEmail, sendPrestataireRecoveryEmail } from "@/lib/email/sendPrestataireInvite";
import type { Database } from "@/lib/supabase/database.types";

async function linkAndSend(
  auth: SupabaseClient<Database>["auth"]["admin"],
  input: { email: string; type: "invite" | "recovery"; displayName?: string },
): Promise<{ sent: boolean; userId?: string; error?: string }> {
  const redirectTo = `${siteOrigin()}/compte/mot-de-passe`;
  const { data, error } = await auth.generateLink({
    type: input.type,
    email: input.email,
    options: { redirectTo },
  });
  if (error || !data?.properties?.hashed_token || !data.user) {
    const msg = error?.message ?? "";
    if (/user not found|not found/i.test(msg)) {
      return { sent: true };
    }
    return { sent: false, error: msg || "Lien impossible" };
  }

  const confirmUrl = buildAuthConfirmUrl({
    tokenHash: data.properties.hashed_token,
    type: input.type,
  });

  const res =
    input.type === "invite"
      ? await sendPrestataireInviteEmail({
          to: input.email,
          confirmUrl,
          displayName: input.displayName ?? input.email,
        })
      : await sendPrestataireRecoveryEmail({ to: input.email, confirmUrl });

  if (!res.sent) return { sent: false, userId: data.user.id, error: res.reason };
  return { sent: true, userId: data.user.id };
}

export async function sendPrestataireInvite(
  db: SupabaseClient<Database>,
  input: { email: string; displayName: string },
): Promise<{ sent: boolean; userId?: string; error?: string }> {
  const email = input.email.trim().toLowerCase();
  return linkAndSend(db.auth.admin, { email, type: "invite", displayName: input.displayName });
}

export async function resendPrestataireAccess(
  db: SupabaseClient<Database>,
  profileUserId: string,
  email: string,
  displayName: string,
): Promise<{ sent: boolean; error?: string }> {
  const { data: userData, error } = await db.auth.admin.getUserById(profileUserId);
  if (error || !userData.user) return { sent: false, error: error?.message ?? "Compte introuvable" };

  const confirmed = Boolean(userData.user.email_confirmed_at ?? userData.user.confirmed_at);
  const type = confirmed ? "recovery" : "invite";
  const out = await linkAndSend(db.auth.admin, { email, type, displayName });
  return { sent: out.sent, error: out.error };
}

export async function sendPrestataireRecovery(
  db: SupabaseClient<Database>,
  email: string,
): Promise<{ sent: boolean; error?: string }> {
  const normalized = email.trim().toLowerCase();
  const out = await linkAndSend(db.auth.admin, { email: normalized, type: "recovery" });
  return { sent: out.sent, error: out.error };
}