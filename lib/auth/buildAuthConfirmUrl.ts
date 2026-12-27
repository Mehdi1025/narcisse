import "server-only";

const ALLOWED_NEXT = ["/compte/mot-de-passe"];

export function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
}

export function buildAuthConfirmUrl(input: {
  tokenHash: string;
  type: "invite" | "recovery";
  next?: string;
}): string {
  const site = siteOrigin();
  if (!site) throw new Error("NEXT_PUBLIC_SITE_URL manquant");
  const next = ALLOWED_NEXT.includes(input.next ?? "") ? input.next! : "/compte/mot-de-passe";
  const q = new URLSearchParams({
    token_hash: input.tokenHash,
    type: input.type,
    next,
  });
  return `${site}/auth/confirm?${q.toString()}`;
}