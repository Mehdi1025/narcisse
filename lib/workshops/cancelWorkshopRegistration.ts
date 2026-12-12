import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe/server";
import { shouldPromoteAfterCancellation, tryPromoteWorkshopWaitlist } from "@/lib/workshops/promoteWaitlist";
import { revalidateWorkshops } from "@/lib/cache/revalidatePublic";

type RegRow = {
  id: string;
  workshop_id: string;
  status: string;
  paid_at: string | null;
  refunded_at: string | null;
  stripe_payment_intent_id: string | null;
  stripe_checkout_session_id: string | null;
};

async function resolvePaymentIntentId(reg: RegRow): Promise<string | null> {
  if (reg.stripe_payment_intent_id) return reg.stripe_payment_intent_id;
  const stripe = getStripe();
  if (!stripe || !reg.stripe_checkout_session_id) return null;
  try {
    const session = await stripe.checkout.sessions.retrieve(reg.stripe_checkout_session_id);
    const pi = session.payment_intent;
    return typeof pi === "string" ? pi : pi?.id ?? null;
  } catch {
    return null;
  }
}

/** Annule une inscription ; rembourse Stripe si elle était payée. */
export async function cancelWorkshopRegistrationWithRefund(
  registrationId: string,
): Promise<{ error?: string; registration?: RegRow; promotedRegistrationId?: string | null }> {
  const db = createAdminClient();
  const { data, error: loadErr } = await db
    .from("workshop_registrations")
    .select("id, workshop_id, status, paid_at, refunded_at, stripe_payment_intent_id, stripe_checkout_session_id")
    .eq("id", registrationId)
    .single();

  const reg = data as RegRow | null;
  if (loadErr || !reg) return { error: loadErr?.message ?? "Inscription introuvable" };
  if (reg.status === "cancelled") {
    return { registration: reg, promotedRegistrationId: null };
  }

  const previousStatus = reg.status;
  const wasPaid = Boolean(reg.paid_at) && !reg.refunded_at;
  let paymentIntentId = reg.stripe_payment_intent_id;
  if (wasPaid && !paymentIntentId) {
    paymentIntentId = await resolvePaymentIntentId(reg);
  }

  if (wasPaid) {
    const stripe = getStripe();
    if (stripe && paymentIntentId) {
      try {
        await stripe.refunds.create(
          { payment_intent: paymentIntentId },
          { idempotencyKey: `workshop-refund-${registrationId}` },
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Remboursement Stripe impossible";
        return { error: msg };
      }
    } else if (stripe) {
      return { error: "Paiement Stripe introuvable pour cette inscription" };
    }
  }

  const { data: updated, error: updErr } = await db
    .from("workshop_registrations")
    .update({
      status: "cancelled",
      waitlist_position: null,
      refunded_at: wasPaid ? new Date().toISOString() : reg.refunded_at,
      stripe_payment_intent_id: paymentIntentId ?? reg.stripe_payment_intent_id,
    })
    .eq("id", registrationId)
    .select("id, workshop_id, status, paid_at, refunded_at, stripe_payment_intent_id, stripe_checkout_session_id")
    .single();

  if (updErr || !updated) return { error: updErr?.message ?? "Annulation impossible" };

  if (previousStatus === "waitlist") {
    await db.rpc("renumber_workshop_waitlist", { p_workshop_id: reg.workshop_id });
  }

  let promotedId: string | null = null;
  if (shouldPromoteAfterCancellation(previousStatus)) {
    promotedId = await tryPromoteWorkshopWaitlist(reg.workshop_id);
  }

  revalidateWorkshops();
  return { registration: updated as RegRow, promotedRegistrationId: promotedId };
}