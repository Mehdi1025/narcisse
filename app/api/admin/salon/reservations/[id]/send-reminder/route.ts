import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { sendSalonReminderEmail } from "@/lib/email/sendSalonReminder";

type Ctx = { params: Promise<{ id: string }> };

/** Recette : envoi rappel J-1 sans attendre le cron (`force` ignore reminder_email_sent_at). */
export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let force = true;
  try {
    const json = await request.json();
    if ((json as { force?: boolean }).force === false) force = false;
  } catch {
    /* défaut force pour recette admin */
  }

  const result = await sendSalonReminderEmail(id, { force });
  if (!result.sent) {
    return NextResponse.json(
      { error: "Rappel non envoyé — statut doit être confirmee, e-mail cliente et Resend requis" },
      { status: 400 },
    );
  }
  return NextResponse.json({ sent: true });
}