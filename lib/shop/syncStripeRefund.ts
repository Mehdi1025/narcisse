import "server-only";
import { revalidateShop } from "@/lib/cache/revalidatePublic";
import { createAdminClient } from "@/lib/supabase/admin";
import type Stripe from "stripe";

/** Aligne la commande si le remboursement a été déclenché depuis le tableau de bord Stripe. */
export async function syncOrderFromChargeRefunded(charge: Stripe.Charge): Promise<void> {
  const pi = charge.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id;
  if (!paymentIntentId) return;

  const db = createAdminClient();
  const { data: order } = await db
    .from("shop_orders")
    .select("id, payment_status, status")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .maybeSingle();

  if (!order || order.payment_status === "refunded") return;
  if (order.payment_status !== "paid" && order.payment_status !== "refunding") return;

  await db
    .from("shop_orders")
    .update({
      status: "refunded",
      payment_status: "refunded",
      admin_note: "Remboursement synchronisé depuis Stripe",
    })
    .eq("id", order.id);

  revalidateShop();
}