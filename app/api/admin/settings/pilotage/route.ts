import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDbErrorMessage } from "@/lib/api/adminDbError";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { createAdminClient } from "@/lib/supabase/admin";

const patchSchema = z.object({
  treasury_balance_cents: z.number().int().optional(),
  treasury_balance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  treasury_alert_cents: z.number().int().min(0).optional(),
  commission_payment_day: z.number().int().min(1).max(28).optional(),
});

function jsonInt(val: unknown, fallback: number): number {
  if (val == null) return fallback;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "object" && val !== null) {
    const inner = (val as { toString?: () => string });
    const n = Number(String(inner).replace(/"/g, ""));
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function jsonStr(val: unknown, fallback: string): string {
  if (val == null) return fallback;
  if (typeof val === "string") return val.replace(/^"|"$/g, "");
  return String(val).replace(/^"|"$/g, "") || fallback;
}

async function loadSettings(db: ReturnType<typeof createAdminClient>) {
  const keys = ["treasury_balance_cents", "treasury_balance_date", "treasury_alert_cents", "commission_payment_day"];
  const { data } = await db.from("shop_settings").select("key, value").in("key", keys);
  const map = new Map((data ?? []).map((r) => [r.key, r.value]));
  return {
    treasury_balance_cents: jsonInt(map.get("treasury_balance_cents"), 0),
    treasury_balance_date: jsonStr(map.get("treasury_balance_date"), new Date().toISOString().slice(0, 10)),
    treasury_alert_cents: jsonInt(map.get("treasury_alert_cents"), 0),
    commission_payment_day: jsonInt(map.get("commission_payment_day"), 5),
  };
}

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const db = createAdminClient();
  return NextResponse.json(await loadSettings(db));
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const db = createAdminClient();
  const rows: { key: string; value: unknown }[] = [];
  if (parsed.data.treasury_balance_cents !== undefined) {
    rows.push({ key: "treasury_balance_cents", value: parsed.data.treasury_balance_cents });
  }
  if (parsed.data.treasury_balance_date !== undefined) {
    rows.push({ key: "treasury_balance_date", value: JSON.stringify(parsed.data.treasury_balance_date) });
  }
  if (parsed.data.treasury_alert_cents !== undefined) {
    rows.push({ key: "treasury_alert_cents", value: parsed.data.treasury_alert_cents });
  }
  if (parsed.data.commission_payment_day !== undefined) {
    rows.push({ key: "commission_payment_day", value: parsed.data.commission_payment_day });
  }

  for (const row of rows) {
    const { error } = await db.from("shop_settings").upsert({ key: row.key, value: row.value }, { onConflict: "key" });
    if (error) return NextResponse.json({ error: adminDbErrorMessage() }, { status: 500 });
  }

  return NextResponse.json(await loadSettings(db));
}