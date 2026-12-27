"use client";

import type { Profile, WorkerId } from "@/lib/app/types";
import { Card, Empty } from "./ui";

/** Notifications métier : à brancher sur l'API (hors démo locale). */
export default function Notifications({
  profile: _profile,
  workerId: _workerId,
}: {
  profile: Profile;
  workerId?: WorkerId;
}) {
  return (
    <Card className="max-w-3xl">
      <Empty>Aucune notification pour le moment.</Empty>
    </Card>
  );
}