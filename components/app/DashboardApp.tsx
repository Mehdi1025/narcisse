"use client";
import { useCallback, useEffect, useState } from "react";
import { StoreProvider, ToastProvider } from "@/lib/app/store";
import Shell, { NAV, type ViewId } from "./Shell";
import GlassShell from "./admin/glass/GlassShell";
import Overview from "./admin/Overview";
import AdminAgenda from "./admin/Agenda";
import Reservations from "./admin/Reservations";
import AdminTasks from "./admin/Tasks";
import Team from "./admin/Team";
import AdminBoutique from "./admin/Boutique";
import AdminWorkshops from "./admin/Workshops";
import Soon from "./Soon";
import AdminSettings from "./admin/Settings";
import AdminClients from "./admin/Clients";
import AdminFinances from "./admin/Finances";
import Pilotage from "./admin/Pilotage";
import Notifications from "./Notifications";

function readHash(): { view: ViewId } {
  const [, v] = window.location.hash.replace(/^#\/?/, "").split("/");
  const views = NAV.admin.map((n) => n.id);
  const view = views.includes(v as ViewId) ? (v as ViewId) : views[0];
  return { view };
}

export default function DashboardApp() {
  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState<ViewId>("overview");

  useEffect(() => {
    setView(readHash().view);
    setMounted(true);
    const onHash = () => setView(readHash().view);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const hash = `#admin/${view}`;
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
      <div className="grid min-h-dvh place-items-center bg-encre text-ivoire/60">
        <p className="app-label !text-ivoire/50">Chargement de l&apos;espace…</p>
      </div>
    );
  }

  return (
    <StoreProvider syncRole="admin">
      <ToastProvider>
        <GlassShell view={view} go={go}>
          <div key={view} className="app-fade">
            {view === "overview" && <Overview go={go} />}
            {view === "agenda" && <AdminAgenda />}
            {view === "reservations" && <Reservations />}
            {view === "clients" && <AdminClients />}
            {view === "tasks" && <AdminTasks />}
            {view === "team" && <Team />}
            {view === "boutique" && <AdminBoutique />}
            {view === "events" && <AdminWorkshops />}
            {view === "settings" && <AdminSettings />}
            {view === "finances" && <AdminFinances />}
            {view === "pilotage" && <Pilotage />}
            {view === "notifications" && <Notifications profile="admin" />}
          </div>
        </GlassShell>
      </ToastProvider>
    </StoreProvider>
  );
}