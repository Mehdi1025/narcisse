import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { revalidateWorkshops } from "@/lib/cache/revalidatePublic";
import { checkoutBlockedForLive } from "@/lib/legal/stripeMode";
import { enforceRateLimit } from "@/lib/rateLimit/check";
import { siteOrigin } from "@/lib/shop/config";
import { getStripe } from "@/lib/stripe/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { maybeSendWorkshopConfirmationAfterRegister } from "@/lib/email/sendWorkshopConfirmation";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const rateErr = await enforceRateLimit("workshop_register", 6, request);
  if (rateErr) return NextResponse.json({ error: rateErr }, { status: 429 });

  const { id } = await ctx.params;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const o = json as Record<string, unknown>;
  const full_name = typeof o.full_name === "string" ? o.full_name.trim() : "";
  const email = typeof o.email === "string" ? o.email.trim() : "";
  const phone = typeof o.phone === "string" ? o.phone.trim() : "";

  if (!full_name || !email) {
    return NextResponse.json({ error: "Nom et e-mail requis" }, { status: 400 });
  }

  const supabase = await createClient();

  const { data: workshop } = await supabase
    .from("workshops")
    .select("id, title, price_cents, status, ends_at")
    .eq("id", id)
    .eq("status", "published")
    .maybeSingle();

  if (!workshop || new Date(workshop.ends_at) <= new Date()) {
    return NextResponse.json({ error: "Atelier indisponible" }, { status: 400 });
  }

  const priceCents = workshop.price_cents ?? 0;

  if (priceCents <= 0) {
    const { data, error } = await supabase.rpc("register_for_workshop", {
      p_workshop_id: id,
      p_full_name: full_name,
      p_email: email,
      p_phone: phone || null,
    });

    if (error) {
      const msg = error.message.includes("déjà inscrite") ? error.message : "Inscription impossible pour cet atelier.";
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    revalidateWorkshops();
    const regId = typeof data === "object" && data && "id" in data ? String((data as { id: string }).id) : undefined;
    await maybeSendWorkshopConfirmationAfterRegister(regId);
    return NextResponse.json({ result: data });
  }

  if (checkoutBlockedForLive()) {
    return NextResponse.json({ error: "Les inscriptions payantes ouvrent très prochainement." }, { status: 503 });
  }

  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "Paiement en ligne non configuré." }, { status: 503 });
  }

  const { data: started, error: startErr } = await supabase.rpc("start_paid_workshop_registration", {
    p_workshop_id: id,
    p_full_name: full_name,
    p_email: email,
    p_phone: phone || null,
  });

  if (startErr || !started) {
    const msg =
      startErr?.message.includes("déjà inscrite") || startErr?.message.includes("Complet")
        ? startErr.message
        : "Inscription impossible pour cet atelier.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const regId = typeof started.id === "string" ? started.id : null;
  const amount = typeof started.price_cents === "number" ? started.price_cents : priceCents;
  const workshopTitle =
    typeof started.workshop_title === "string" ? started.workshop_title : workshop.title;

  if (!regId) {
    return NextResponse.json({ error: "Inscription impossible." }, { status: 500 });
  }

  const origin = siteOrigin().replace(/\/$/, "");
  const sessionTtlSec = 30 * 60;

  const sessionParams = {
    mode: "payment" as const,
    automatic_payment_methods: { enabled: true as const, allow_redirects: "never" as const },
    customer_email: email,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: amount,
          product_data: { name: `Atelier — ${workshopTitle}` },
        },
      },
    ],
    expires_at: Math.floor(Date.now() / 1000) + sessionTtlSec,
    metadata: {
      kind: "workshop",
      workshop_registration_id: regId,
      workshop_id: id,
    },
    success_url: `${origin}/ateliers/merci?atelier=${encodeURIComponent(workshopTitle)}`,
    cancel_url: `${origin}/ateliers?annule=1`,
  } as Stripe.Checkout.SessionCreateParams;

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.create(sessionParams);
  } catch {
    const db = createAdminClient();
    await db.rpc("cancel_workshop_registration_pending", { p_registration_id: regId });
    return NextResponse.json({ error: "Paiement momentanément indisponible, réessayez." }, { status: 502 });
  }

  if (!session.url) {
    const db = createAdminClient();
    await db.rpc("cancel_workshop_registration_pending", { p_registration_id: regId });
    return NextResponse.json({ error: "Paiement momentanément indisponible, réessayez." }, { status: 502 });
  }

  const db = createAdminClient();
  await db.from("workshop_registrations").update({ stripe_checkout_session_id: session.id }).eq("id", regId);

  return NextResponse.json({ checkoutUrl: session.url, registrationId: regId });
}