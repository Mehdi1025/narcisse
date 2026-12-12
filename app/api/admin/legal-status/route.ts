import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { missingLegalFields } from "@/lib/legal/status";
import { serverShippingEnabled } from "@/lib/shop/defaults";

export async function GET() {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  return NextResponse.json({
    missing: missingLegalFields(),
    shopShippingEnabled: serverShippingEnabled(),
  });
}