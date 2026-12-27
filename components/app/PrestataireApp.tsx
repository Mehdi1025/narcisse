"use client";
import { useCallback, useEffect, useState } from "react";
import { StoreProvider, ToastProvider } from "@/lib/app/store";
import type { WorkerId } from "@/lib/app/types";
import Shell, { NAV, type ViewId } from "./Shell";
import Today from "./worker/Today";
import Week from "./worker/Week";
import Unavailability from "./worker/Unavailability";
import Notifications from "./Notifications";
import MesReleves from "./worker/MesReleves";
import MesDocuments from "./worker/MesDocuments";

function readHash(): { view: ViewId } {
  const [, v] = window.location.hash.replace(/^#\/?/, "").split("/");
  const views = NAV.prestataire.map((n) => n.id);
  const view = views.includes(v as ViewId) ? (v as ViewId) : views[0];
  return { view };
}

export default function PrestataireApp({
  workerId,
  displayName,
  initials,
}: {
  workerId: WorkerId;
  displayName: string;
  initials: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState<ViewId>("today");

  useEffect(() => {
    setView(readHash().view);
    setMounted(true);
    const onHash = () => setView(readHash().view);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const hash = `#prestataire/${view}`;
    if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
  }, [mounted, view]);

  useEffect(() => {
    if (!mounted) return;
    document.getElementById("app-main")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [mounted, view]);

  const go = useCallback((next: ViewId) => setView(next), []);

  if (!mounted) {
    return (
      <div className="grid min-h-dvh place-items-center bg-papier text-encre/50">
        <p className="app-label">Chargement de l&apos;espace…</p>
      </div>
    );
  }

  return (
    <StoreProvider syncRole="prestataire">
      <ToastProvider>
        <Shell
          profile="prestataire"
          workerId={workerId}
          session={{ name: displayName, initials }}
          view={view}
          go={go}
        >
          <div key={view} className="app-fade">
            {view === "today" && <Today me={workerId} go={go} />}
            {view === "week" && <Week me={workerId} />}
            {view === "off" && <Unavailability me={workerId} />}
            {view === "notifications" && <Notifications profile="prestataire" workerId={workerId} />}
            {view === "releves" && <MesReleves />}
            {view === "documents" && <MesDocuments />}
          </div>
        </Shell>
      </ToastProvider>
    </StoreProvider>
  );
}