import "server-only";
import { getStripe } from "@/lib/stripe/server";
import type Stripe from "stripe";

function stripeSessionAlreadyClosed(message: string): boolean {
  return /already|complete|expired/i.test(message);
}

/** Ferme la page Checkout Stripe pour qu'un paiement tardif ne soit plus possible. */
export async function expireStripeCheckoutSession(sessionId: string): Promise<void> {
  const stripe = getStripe();
  if (!stripe) return;
  try {
    await stripe.checkout.sessions.expire(sessionId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (stripeSessionAlreadyClosed(msg)) return;
    throw e instanceof Error ? e : new Error(msg);
  }
}

/** Rembourse une session Checkout déjà payée (idempotent si déjà remboursé). */
export async function refundStripeCheckoutSession(
  session: Stripe.Checkout.Session,
  idempotencyKey?: string,
): Promise<boolean> {
  const stripe = getStripe();
  if (!stripe) return false;
  const pi = session.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id;
  if (!paymentIntentId) return false;
  try {
    const opts = idempotencyKey ? { idempotencyKey } : undefined;
    await stripe.refunds.create({ payment_intent: paymentIntentId }, opts);
    return true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/already been refunded|charge_already_refunded/i.test(msg)) return true;
    console.error("stripe_refund_after_cancel", paymentIntentId, msg);
    return false;
  }
}