import type { FulfillmentType, ShopOrderStatus } from "@/lib/shop/types";

export type TransitionCtx = {
  payment_status: string;
  fulfillment: FulfillmentType;
};

type TransitionResult = { ok: true } | { ok: false; reason: string };

const PAID_PAYMENT = (ctx: TransitionCtx) =>
  ctx.payment_status === "paid" || ctx.payment_status === "refunding";

export function canTransition(
  from: ShopOrderStatus,
  to: ShopOrderStatus,
  ctx: TransitionCtx,
): TransitionResult {
  if (to === "cancelled") {
    if (ctx.payment_status !== "pending") {
      return { ok: false, reason: "Transition impossible : seules les commandes en attente de paiement peuvent être annulées." };
    }
    return { ok: true };
  }

  if (to === "refunded") {
    if (ctx.payment_status !== "paid" && ctx.payment_status !== "refunding") {
      return { ok: false, reason: "Transition impossible : commande non payée." };
    }
    return { ok: true };
  }

  if (!PAID_PAYMENT(ctx)) {
    return { ok: false, reason: "Transition impossible : commande non payée." };
  }

  if (to === "preparing" && from === "paid") return { ok: true };

  if (to === "ready_pickup" && ctx.fulfillment === "pickup" && from === "preparing") return { ok: true };

  if (to === "shipped" && ctx.fulfillment === "shipping" && from === "preparing") return { ok: true };

  if (to === "delivered" && ctx.fulfillment === "pickup" && from === "ready_pickup") return { ok: true };

  if (to === "delivered" && ctx.fulfillment === "shipping" && from === "shipped") return { ok: true };

  return { ok: false, reason: "Transition impossible pour cet état de commande." };
}