import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";
import { canTransition } from "@/lib/shop/transitions";

function normalizeName(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const body = json as { orderNumber?: string; confirmName?: string };
  const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim() : "";
  const confirmName = typeof body.confirmName === "string" ? body.confirmName.trim() : "";
  if (!orderNumber || !confirmName) {
    return NextResponse.json({ error: "Numéro de commande et nom requis" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: order, error: loadErr } = await db
    .from("shop_orders")
    .select("*, shop_order_lines(*)")
    .eq("order_number", orderNumber)
    .maybeSingle();

  if (loadErr) return NextResponse.json({ error: loadErr.message }, { status: 500 });
  if (!order) return NextResponse.json({ error: "Numéro de commande introuvable" }, { status: 404 });
  if (order.fulfillment !== "pickup") {
    return NextResponse.json({ error: "Cette commande n'est pas en retrait sur place" }, { status: 400 });
  }
  if (normalizeName(order.customer_name) !== normalizeName(confirmName)) {
    return NextResponse.json({ error: "Le nom ne correspond pas à la commande" }, { status: 400 });
  }

  const gate = canTransition(order.status, "delivered", {
    payment_status: order.payment_status,
    fulfillment: order.fulfillment,
  });
  if (!gate.ok) return NextResponse.json({ error: gate.reason }, { status: 400 });

  const { data: updated, error } = await db
    .from("shop_orders")
    .update({ status: "delivered" })
    .eq("id", order.id)
    .select("*, shop_order_lines(*)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ order: updated });
}