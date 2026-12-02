import "server-only";
import { getStripe } from "@/lib/stripe/server";
import type Stripe from "stripe";

/** Ferme la page Checkout Stripe pour qu'un paiement tardif ne soit plus possible. */
export async function expireStripeCheckoutSession(sessionId: string): Promise<void> {
  const stripe = getStripe();
  if (!stripe) return;
  try {
    await stripe.checkout.sessions.expire(sessionId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/already|complete|expired/i.test(msg)) return;
    console.warn("stripe_session_expire", sessionId, msg);
  }
}

/** Rembourse une session Checkout déjà payée (idempotent si déjà remboursé). */
export async function refundStripeCheckoutSession(session: Stripe.Checkout.Session): Promise<boolean> {
  const stripe = getStripe();
  if (!stripe) return false;
  const pi = session.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id;
  if (!paymentIntentId) return false;
  try {
    await stripe.refunds.create({ payment_intent: paymentIntentId });
    return true;
  } catch (e) {
    console.error("stripe_refund_after_cancel", paymentIntentId, e instanceof Error ? e.message : e);
    return false;
  }
}