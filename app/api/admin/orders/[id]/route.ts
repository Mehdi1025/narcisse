import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { maybeSendReadyPickupOnTransition } from "@/lib/email/sendOrderReadyPickup";
import { maybeSendShippedOnTransition } from "@/lib/email/sendOrderShipped";
import { processOrderCancellation } from "@/lib/shop/cancelPaidOrder";
import type { ShopOrderStatus } from "@/lib/shop/types";
import { canTransition } from "@/lib/shop/transitions";
import { createAdminClient } from "@/lib/supabase/admin";

const ALLOWED: ShopOrderStatus[] = [
  "preparing",
  "ready_pickup",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
];

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const body = json as {
    status?: string;
    admin_note?: string;
    shipping_note?: string;
    restoreStock?: boolean;
    reason?: string;
  };
  const note = typeof body.admin_note === "string" ? body.admin_note.trim() || null : undefined;
  const shippingNote =
    typeof body.shipping_note === "string" ? body.shipping_note.trim() || null : undefined;
  const restoreStock = body.restoreStock === true;

  if (typeof body.status === "string") {
    if (!ALLOWED.includes(body.status as ShopOrderStatus)) {
      return NextResponse.json({ error: "Statut non autorisé" }, { status: 400 });
    }
    const db = createAdminClient();
    const { data: before } = await db
      .from("shop_orders")
      .select("status, payment_status, fulfillment")
      .eq("id", id)
      .single();
    if (!before) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
    const prev = before.status as ShopOrderStatus;

    if (body.status === "cancelled" || body.status === "refunded") {
      const gate = canTransition(prev, body.status as ShopOrderStatus, {
        payment_status: before.payment_status,
        fulfillment: before.fulfillment,
      });
      if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 400 });

      if (body.status === "refunded") {
        const reason = typeof body.reason === "string" ? body.reason.trim() : "";
        if (!reason) {
          return NextResponse.json({ error: "Le motif du remboursement est obligatoire" }, { status: 400 });
        }
      }

      const result = await processOrderCancellation(id, body.status as "cancelled" | "refunded", {
        note:
          body.status === "refunded"
            ? typeof body.reason === "string"
              ? body.reason.trim()
              : undefined
            : note ?? undefined,
        restoreStock: body.status === "refunded" ? restoreStock : undefined,
      });
      if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
      const { data: lines } = await auth.supabase.from("shop_order_lines").select("*").eq("order_id", id);
      return NextResponse.json({ order: { ...result.order, shop_order_lines: lines ?? [] } });
    }

    const gate = canTransition(prev, body.status as ShopOrderStatus, {
      payment_status: before.payment_status,
      fulfillment: before.fulfillment,
    });
    if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 400 });

    const patch: { status?: ShopOrderStatus; admin_note?: string | null; shipping_note?: string | null } = {
      status: body.status as ShopOrderStatus,
    };
    if (body.status === "shipped") {
      if (shippingNote !== undefined) patch.shipping_note = shippingNote;
    } else if (note !== undefined) {
      patch.admin_note = note;
    }

    const { data, error } = await auth.supabase
      .from("shop_orders")
      .update(patch)
      .eq("id", id)
      .select("*, shop_order_lines(*)")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (body.status === "ready_pickup") {
      await maybeSendReadyPickupOnTransition(id, prev, body.status);
    }
    if (body.status === "shipped") {
      await maybeSendShippedOnTransition(id, prev, body.status);
    }
    return NextResponse.json({ order: data });
  }

  if (note !== undefined) {
    const { data, error } = await auth.supabase
      .from("shop_orders")
      .update({ admin_note: note })
      .eq("id", id)
      .select("*, shop_order_lines(*)")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ order: data });
  }

  return NextResponse.json({ error: "Aucune modification" }, { status: 400 });
}