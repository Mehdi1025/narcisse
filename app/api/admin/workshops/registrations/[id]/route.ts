import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { shouldPromoteAfterCancellation, tryPromoteWorkshopWaitlist } from "@/lib/workshops/promoteWaitlist";

type Ctx = { params: Promise<{ id: string }> };

const ALLOWED = new Set(["registered", "waitlist", "cancelled", "attended"]);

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

  const status = (json as { status?: string }).status;
  if (!status || !ALLOWED.has(status)) {
    return NextResponse.json({ error: "Statut invalide" }, { status: 400 });
  }

  const { data: before } = await auth.supabase
    .from("workshop_registrations")
    .select("status, workshop_id")
    .eq("id", id)
    .single();

  const patch: { status: string; waitlist_position?: number | null } = { status };
  if (status !== "waitlist") patch.waitlist_position = null;

  const { data, error } = await auth.supabase
    .from("workshop_registrations")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  let promotedId: string | null = null;
  if (
    status === "cancelled" &&
    before &&
    shouldPromoteAfterCancellation(before.status) &&
    before.workshop_id
  ) {
    promotedId = await tryPromoteWorkshopWaitlist(before.workshop_id);
  }

  return NextResponse.json({ registration: data, promotedRegistrationId: promotedId });
}