import { NextResponse } from "next/server";
import { fulfillPaidStripeCheckout } from "@/lib/shop/fulfillStripeCheckout";
import { syncOrderFromChargeRefunded } from "@/lib/shop/syncStripeRefund";
import { getStripe } from "@/lib/stripe/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type Stripe from "stripe";

export const dynamic = "force-dynamic";

async function releasePendingOrder(orderId: string, note: string) {
  const db = createAdminClient();
  await db.rpc("release_stock_reservation_for_order", { p_order_id: orderId, p_note: note });
  await db
    .from("shop_orders")
    .update({ status: "cancelled", payment_status: "failed" })
    .eq("id", orderId)
    .eq("payment_status", "pending");
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: "Webhook non configuré" }, { status: 503 });
  }

  const sig = request.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "Signature manquante" }, { status: 400 });

  const raw = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, sig, secret);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Signature invalide";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  if (event.type === "charge.refunded") {
    try {
      await syncOrderFromChargeRefunded(event.data.object as Stripe.Charge);
    } catch (e) {
      console.error("charge_refunded_sync", e instanceof Error ? e.message : e);
    }
  }

  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.order_id;
    if (orderId) await releasePendingOrder(orderId, "Session Stripe expirée");
  }

  if (event.type === "checkout.session.async_payment_failed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const orderId = session.metadata?.order_id;
    if (orderId) await releasePendingOrder(orderId, "Paiement Stripe échoué ou abandonné");
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    const full = await stripe.checkout.sessions.retrieve(session.id);
    const result = await fulfillPaidStripeCheckout(full);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    if (event.type === "checkout.session.completed" && full.payment_status !== "paid") {
      return NextResponse.json({ received: true, skipped: "payment_not_paid" });
    }
    return NextResponse.json({
      received: true,
      ...(result.refunded ? { refunded: true } : {}),
    });
  }

  return NextResponse.json({ received: true });
}