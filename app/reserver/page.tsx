import type { Metadata } from "next";
import ReserverPublic from "@/components/reserver/ReserverPublic";

export const metadata: Metadata = {
  title: "Prendre rendez-vous — Narcisse",
  description: "Réservez une prestation au salon Narcisse en ligne.",
};

export default function Page() {
  return <ReserverPublic />;
}