import "server-only";
import { revalidateShop } from "@/lib/cache/revalidatePublic";
import { appendAdminNote } from "@/lib/shop/appendAdminNote";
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
    .select("id, payment_status, status, admin_note, total_cents")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .maybeSingle();

  if (!order || order.payment_status === "refunded") return;
  if (order.payment_status !== "paid" && order.payment_status !== "refunding") return;

  const amountRefunded = charge.amount_refunded ?? 0;
  const isFullRefund = amountRefunded >= order.total_cents && order.total_cents > 0;

  if (isFullRefund) {
    const now = new Date().toISOString();
    await db
      .from("shop_orders")
      .update({
        status: "refunded",
        payment_status: "refunded",
        refunded_at: now,
        stock_issue: true,
        admin_note: appendAdminNote(order.admin_note, "Remboursé depuis Stripe : vérifier le stock"),
      })
      .eq("id", order.id);
    revalidateShop();
    return;
  }

  if (amountRefunded > 0) {
    const note = `Remboursement partiel depuis Stripe (${(amountRefunded / 100).toFixed(2)} €) — vérifier la commande`;
    await db
      .from("shop_orders")
      .update({ admin_note: appendAdminNote(order.admin_note, note) })
      .eq("id", order.id);
    revalidateShop();
  }
}