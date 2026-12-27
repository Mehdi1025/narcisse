import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/** IP client — fiable derrière Vercel uniquement (x-vercel-forwarded-for). */
export function clientIp(request: Request): string {
  const vercel = request.headers.get("x-vercel-forwarded-for");
  if (vercel) return vercel.split(",")[0]?.trim() ?? "unknown";
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() ?? "unknown";
  return "unknown";
}

export function emailFingerprint(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
}

/** Retourne null si OK, sinon message d'erreur (trop de requêtes). */
export async function enforceRateLimit(
  bucket: string,
  maxPerMinute: number,
  request: Request,
): Promise<string | null> {
  return enforceRateLimitWindow(`${bucket}:${clientIp(request)}`, maxPerMinute, 60);
}

export async function enforceRateLimitWindow(
  bucket: string,
  maxHits: number,
  windowSeconds: number,
): Promise<string | null> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("check_rate_limit", {
    p_bucket: bucket,
    p_max_hits: maxHits,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("[rate-limit]", error.message);
    return null;
  }
  if (data === false) return "Trop de tentatives — réessayez plus tard.";
  return null;
}