import "server-only";
import { revalidateShop } from "@/lib/cache/revalidatePublic";
import { sendOrderConfirmationEmail } from "@/lib/email/sendOrderConfirmation";
import { appendAdminNote } from "@/lib/shop/appendAdminNote";
import { refundStripeCheckoutSession } from "@/lib/shop/stripeCheckoutSession";
import { createAdminClient } from "@/lib/supabase/admin";
import type Stripe from "stripe";

const AUTO_REFUND_NOTE = "Paiement reçu après annulation : remboursé automatiquement";

export type FulfillCheckoutResult =
  | { ok: true; refunded?: false }
  | { ok: true; refunded: true }
  | { ok: false; status: number; error: string };

function isOrderCancelledRpcError(error: { message?: string; code?: string }): boolean {
  return error.code === "P0001" || error.message === "ORDER_CANCELLED" || /ORDER_CANCELLED/i.test(error.message ?? "");
}

async function recordPaymentRefundedAfterCancel(
  orderId: string,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const idempotencyKey = `refund-cancelled-${orderId}`;
  const refunded = await refundStripeCheckoutSession(session, idempotencyKey);
  if (!refunded) {
    console.error("stripe_paid_after_cancel_refund_failed", orderId);
    return;
  }

  const pi = session.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id ?? null;
  const db = createAdminClient();
  const { data: row } = await db.from("shop_orders").select("admin_note, status").eq("id", orderId).single();
  const now = new Date().toISOString();

  await db
    .from("shop_orders")
    .update({
      payment_status: "refunded",
      refunded_at: now,
      stripe_payment_intent_id: paymentIntentId,
      admin_note: appendAdminNote(row?.admin_note, AUTO_REFUND_NOTE),
    })
    .eq("id", orderId);

  revalidateShop();
  console.warn("stripe_paid_after_cancel", orderId);
}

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
    await recordPaymentRefundedAfterCancel(orderId, full);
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
    if (isOrderCancelledRpcError(error)) {
      await recordPaymentRefundedAfterCancel(orderId, full);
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