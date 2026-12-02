import { createPublicClient } from "@/lib/supabase/public";
import type { PublishedWorkshop } from "@/lib/workshops/types";

const WORKSHOP_COLUMNS =
  "id, title, description, starts_at, ends_at, capacity, location, status, price_cents" as const;

const WORKSHOP_COLUMNS_LEGACY =
  "id, title, description, starts_at, ends_at, capacity, location, status" as const;

export async function getPublishedWorkshops(): Promise<PublishedWorkshop[]> {
  const supabase = createPublicClient();
  let { data, error } = await supabase
    .from("workshops")
    .select(WORKSHOP_COLUMNS)
    .eq("status", "published")
    .gte("ends_at", new Date().toISOString())
    .order("starts_at", { ascending: true });

  if (error?.message.includes("price_cents")) {
    const legacy = await supabase
      .from("workshops")
      .select(WORKSHOP_COLUMNS_LEGACY)
      .eq("status", "published")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at", { ascending: true });
    data = legacy.data?.map((row) => ({ ...row, price_cents: 0 })) ?? null;
    error = legacy.error;
  }

  if (error) throw new Error("Ateliers indisponibles : " + error.message);
  return (data ?? []) as PublishedWorkshop[];
}