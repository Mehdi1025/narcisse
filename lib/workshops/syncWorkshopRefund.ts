import "server-only";
import { revalidateWorkshops } from "@/lib/cache/revalidatePublic";
import { createAdminClient } from "@/lib/supabase/admin";
import { shouldPromoteAfterCancellation, tryPromoteWorkshopWaitlist } from "@/lib/workshops/promoteWaitlist";
import type Stripe from "stripe";

/** Aligne l'inscription atelier si remboursement depuis le dashboard Stripe. */
export async function syncWorkshopRegistrationFromChargeRefunded(charge: Stripe.Charge): Promise<void> {
  const pi = charge.payment_intent;
  const paymentIntentId = typeof pi === "string" ? pi : pi?.id;
  if (!paymentIntentId) return;

  const db = createAdminClient();
  const { data: reg } = await db
    .from("workshop_registrations")
    .select("id, workshop_id, status, refunded_at")
    .eq("stripe_payment_intent_id", paymentIntentId)
    .maybeSingle();

  if (!reg || reg.refunded_at) return;
  if (reg.status === "cancelled") return;

  const previousStatus = reg.status;

  await db
    .from("workshop_registrations")
    .update({
      status: "cancelled",
      waitlist_position: null,
      refunded_at: new Date().toISOString(),
    })
    .eq("id", reg.id);

  if (previousStatus === "waitlist") {
    await db.rpc("renumber_workshop_waitlist", { p_workshop_id: reg.workshop_id });
  }
  if (shouldPromoteAfterCancellation(previousStatus)) {
    await tryPromoteWorkshopWaitlist(reg.workshop_id);
  }

  revalidateWorkshops();
}