import type { Metadata } from "next";
import ReserverPublic from "@/components/reserver/ReserverPublic";

export const metadata: Metadata = {
  title: "Prendre rendez-vous — Narcisse",
  description: "Réservez une prestation au salon Narcisse en ligne.",
};

type Props = { searchParams: Promise<{ service?: string; prestataire?: string }> };

export default async function Page({ searchParams }: Props) {
  const q = await searchParams;
  return <ReserverPublic initialServiceId={q.service?.trim() ?? ""} initialPrestataire={q.prestataire?.trim() ?? ""} />;
}