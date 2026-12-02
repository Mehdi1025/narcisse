import "server-only";
import { revalidateShop } from "@/lib/cache/revalidatePublic";
import { sendOrderConfirmationEmail } from "@/lib/email/sendOrderConfirmation";
import { refundStripeCheckoutSession } from "@/lib/shop/stripeCheckoutSession";
import { createAdminClient } from "@/lib/supabase/admin";
import type Stripe from "stripe";

const CANCELLED_PAYMENT_MSG = "Commande annulée — paiement refusé";

export type FulfillCheckoutResult =
  | { ok: true; refunded?: false }
  | { ok: true; refunded: true }
  | { ok: false; status: number; error: string };

/** Valide une Checkout Session payée et marque la commande comme payée (ou rembourse si annulée). */
export async function fulfillPaidStripeCheckout(full: Stripe.Checkout.Session): Promise<FulfillCheckoutResult> {
  const orderId = full.metadata?.order_id;
  if (!orderId) return { ok: true };

  if (full.payment_status !== "paid") {
    return { ok: true };
  }

  const db = createAdminClient();
  const { data: order } = await db
    .from("shop_orders")
    .select("total_cents, payment_status, status")
    .eq("id", orderId)
    .single();
  if (!order) {
    return { ok: false, status: 400, error: "Commande inconnue" };
  }
  if (full.amount_total != null && order.total_cents !== full.amount_total) {
    console.error("stripe_amount_mismatch", orderId, order.total_cents, full.amount_total);
    return { ok: false, status: 400, error: "Montant incohérent" };
  }

  if (order.status === "cancelled" || order.status === "refunded" || order.payment_status === "failed") {
    await refundStripeCheckoutSession(full);
    console.warn("stripe_paid_after_cancel", orderId);
    return { ok: true, refunded: true };
  }

  const pi = full.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id ?? null;

  const { error } = await db.rpc("complete_shop_order_payment", {
    p_order_id: orderId,
    p_stripe_session_id: full.id,
    p_stripe_payment_intent_id: paymentIntentId,
  });
  if (error) {
    console.error("complete_shop_order_payment", error.message);
    if (error.message.includes(CANCELLED_PAYMENT_MSG) || error.message.includes("annulée")) {
      await refundStripeCheckoutSession(full);
      return { ok: true, refunded: true };
    }
    return { ok: false, status: 500, error: error.message };
  }

  revalidateShop();
  try {
    await sendOrderConfirmationEmail(orderId);
  } catch (e) {
    console.error("order_confirmation_email", e instanceof Error ? e.message : e);
  }

  return { ok: true };
}