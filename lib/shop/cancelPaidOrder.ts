import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidateShop } from "@/lib/cache/revalidatePublic";
import { getStripe } from "@/lib/stripe/server";
import { appendAdminNote } from "@/lib/shop/appendAdminNote";
import { expireStripeCheckoutSession } from "@/lib/shop/stripeCheckoutSession";
import type { ShopOrderTableRow } from "@/lib/supabase/database.types";

export type CancelMode = "cancelled" | "refunded";

export async function processOrderCancellation(
  orderId: string,
  mode: CancelMode,
  opts?: { note?: string; restoreStock?: boolean },
): Promise<{ error?: string; order?: ShopOrderTableRow }> {
  const db = createAdminClient();
  const { data: order, error: loadErr } = await db.from("shop_orders").select("*").eq("id", orderId).single();
  if (loadErr || !order) return { error: loadErr?.message ?? "Commande introuvable" };

  if (order.status === "cancelled" || order.status === "refunded") {
    return { order };
  }

  const adminNote = opts?.note?.trim() || order.admin_note;

  if (order.payment_status === "pending") {
    if (order.stripe_checkout_session_id) {
      try {
        await expireStripeCheckoutSession(order.stripe_checkout_session_id);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Impossible de fermer la session Stripe";
        return { error: msg };
      }
    }
    await db.rpc("release_stock_reservation_for_order", {
      p_order_id: orderId,
      p_note: "Annulation avant paiement",
    });
    const { data: updated, error } = await db
      .from("shop_orders")
      .update({
        status: "cancelled",
        payment_status: "failed",
        admin_note: adminNote,
      })
      .eq("id", orderId)
      .select("*")
      .single();
    if (error) return { error: error.message };
    revalidateShop();
    return { order: updated ?? undefined };
  }

  if (order.payment_status === "paid" || order.payment_status === "refunding") {
    if (mode === "cancelled") {
      return {
        error:
          "Commande déjà payée — utilisez « Rembourser » (avec confirmation). L’annulation simple concerne les commandes en attente de paiement.",
      };
    }

    let claimed = order;
    if (order.payment_status === "paid") {
      const { data: c, error: claimErr } = await db
        .from("shop_orders")
        .update({ payment_status: "refunding" })
        .eq("id", orderId)
        .eq("payment_status", "paid")
        .select("*")
        .single();
      if (claimErr || !c) {
        return { error: claimErr?.message ?? "Impossible de verrouiller la commande pour remboursement" };
      }
      claimed = c;
    }

    const stripe = getStripe();
    let paymentIntentId = claimed.stripe_payment_intent_id;
    if (stripe && !paymentIntentId && claimed.stripe_checkout_session_id) {
      try {
        const session = await stripe.checkout.sessions.retrieve(claimed.stripe_checkout_session_id);
        const pi = session.payment_intent;
        paymentIntentId = typeof pi === "string" ? pi : pi?.id ?? null;
      } catch {
        paymentIntentId = null;
      }
    }

    if (stripe && paymentIntentId) {
      try {
        await stripe.refunds.create(
          { payment_intent: paymentIntentId },
          { idempotencyKey: `refund-${orderId}` },
        );
      } catch (e) {
        await db.from("shop_orders").update({ payment_status: "paid" }).eq("id", orderId).eq("payment_status", "refunding");
        const msg = e instanceof Error ? e.message : "Remboursement Stripe impossible";
        return { error: msg };
      }
    } else if (stripe) {
      await db.from("shop_orders").update({ payment_status: "paid" }).eq("id", orderId).eq("payment_status", "refunding");
      return { error: "Paiement Stripe introuvable pour cette commande" };
    }

    let stockIssue = claimed.stock_issue;
    let stockNote = adminNote;
    const restoreStock = opts?.restoreStock === true;
    if (restoreStock) {
      const { error: stockErr } = await db.rpc("restore_stock_for_paid_order", {
        p_order_id: orderId,
        p_note: "Remboursement commande",
      });
      if (stockErr) {
        stockIssue = true;
        stockNote = appendAdminNote(adminNote, "Stock à remettre manuellement");
        stockNote = appendAdminNote(stockNote, `Stock non restauré : ${stockErr.message}`);
      }
    }

    const refundedAt = new Date().toISOString();
    const { data: updated, error } = await db
      .from("shop_orders")
      .update({
        status: "refunded",
        payment_status: "refunded",
        refunded_at: refundedAt,
        stock_issue: stockIssue,
        admin_note: stockNote,
        stripe_payment_intent_id: paymentIntentId ?? claimed.stripe_payment_intent_id,
      })
      .eq("id", orderId)
      .select("*")
      .single();
    if (error) return { error: error.message };
    revalidateShop();
    return { order: updated ?? undefined };
  }

  const { data: updated, error } = await db
    .from("shop_orders")
    .update({ status: mode, admin_note: adminNote })
    .eq("id", orderId)
    .select("*")
    .single();
  if (error) return { error: error.message };
  revalidateShop();
  return { order: updated ?? undefined };
}