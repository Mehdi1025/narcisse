/** Vrai seulement si la RPC complete_shop_order_payment refuse un paiement sur commande annulée. */
export function isOrderCancelledRpcError(error: { message?: string; code?: string }): boolean {
  return error.message === "ORDER_CANCELLED" || /ORDER_CANCELLED/i.test(error.message ?? "");
}