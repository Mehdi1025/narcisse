import type { Metadata } from "next";
import ManageReservation from "@/components/reserver/ManageReservation";

export const metadata: Metadata = {
  title: "Gérer mon rendez-vous — Narcisse",
  description: "Consulter ou annuler votre rendez-vous au salon Narcisse.",
};

type Props = { params: Promise<{ token: string }> };

export default async function Page({ params }: Props) {
  const { token } = await params;
  return <ManageReservation token={token} />;
}