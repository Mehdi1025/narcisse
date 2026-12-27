import "server-only";
import { maybeSendWorkshopConfirmationAfterRegister } from "@/lib/email/sendWorkshopConfirmation";
import { revalidateWorkshops } from "@/lib/cache/revalidatePublic";
import { createAdminClient } from "@/lib/supabase/admin";
import type Stripe from "stripe";

export type FulfillWorkshopResult = { ok: true } | { ok: false; error: string; status: number };

export async function fulfillPaidWorkshopCheckout(session: Stripe.Checkout.Session): Promise<FulfillWorkshopResult> {
  const registrationId = session.metadata?.workshop_registration_id;
  if (!registrationId) {
    return { ok: false, error: "Inscription atelier absente", status: 400 };
  }

  if (session.payment_status !== "paid") {
    return { ok: false, error: "Paiement non finalisé", status: 400 };
  }

  const pi = session.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id ?? null;

  const db = createAdminClient();
  const amountCents = typeof session.amount_total === "number" ? session.amount_total : null;
  const { data, error } = await db.rpc("confirm_workshop_registration_payment", {
    p_registration_id: registrationId,
    p_stripe_session_id: session.id,
    p_stripe_payment_intent_id: paymentIntentId,
    p_amount_cents: amountCents,
  });

  if (error) {
    console.error("confirm_workshop_registration_payment", error.message);
    return { ok: false, error: error.message, status: 500 };
  }

  revalidateWorkshops();
  await maybeSendWorkshopConfirmationAfterRegister(registrationId);
  void data;
  return { ok: true };
}

export function isWorkshopCheckoutSession(session: Stripe.Checkout.Session): boolean {
  return session.metadata?.kind === "workshop" && Boolean(session.metadata?.workshop_registration_id);
}