import { NextResponse } from "next/server";
import { z } from "zod";
import { sendPrestataireRecovery } from "@/lib/prestataire/inviteAuth";
import { clientIp, emailFingerprint, enforceRateLimitWindow } from "@/lib/rateLimit/check";
import { createAdminClient } from "@/lib/supabase/admin";

const bodySchema = z.object({ email: z.string().email() });

const GENERIC = { ok: true as const, message: "Si un compte existe pour cet e-mail, un lien vous a été envoyé." };

export async function POST(request: Request) {
  const ipBucket = `forgot-pw:ip:${clientIp(request)}`;
  const ipLimited = await enforceRateLimitWindow(ipBucket, 5, 15 * 60);
  if (ipLimited) {
    return NextResponse.json({ error: ipLimited }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(GENERIC);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const fp = emailFingerprint(email);
  const mailLimited = await enforceRateLimitWindow(`forgot-pw:mail:${fp}`, 3, 3600);
  if (mailLimited) {
    return NextResponse.json(GENERIC);
  }

  const db = createAdminClient();
  const { data: profile } = await db.from("profiles").select("id").eq("username", email).maybeSingle();
  if (profile) {
    await sendPrestataireRecovery(db, email);
  }

  return NextResponse.json(GENERIC);
}