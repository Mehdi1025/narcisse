import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { sendSalonConfirmationEmail } from "@/lib/email/sendSalonConfirmation";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let force = false;
  try {
    const json = await request.json();
    force = Boolean((json as { force?: boolean }).force);
  } catch {
    /* body vide OK */
  }

  const result = await sendSalonConfirmationEmail(id, { force });
  if (!result.sent) {
    return NextResponse.json({ error: "E-mail non envoyé (Resend ou données manquantes)" }, { status: 400 });
  }
  return NextResponse.json({ sent: true });
}