import { NextResponse } from "next/server";
import { mapSalonRpcError } from "@/lib/salon/mapSalonRpcError";
import { enforceRateLimit } from "@/lib/rateLimit/check";
import { createAdminClient } from "@/lib/supabase/admin";

type Ctx = { params: Promise<{ token: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const limited = await enforceRateLimit("salon-cancel-token", 6, request);
  if (limited) return NextResponse.json({ error: limited }, { status: 429 });

  const { token } = await ctx.params;
  const db = createAdminClient();
  const { data, error } = await db.rpc("cancel_salon_reservation_by_management_token", { p_token: token });
  if (error) {
    const mapped = mapSalonRpcError(error);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  return NextResponse.json({ result: data });
}