"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Button, Card, Field } from "../ui";

type Doc = {
  id: string;
  doc_type: string;
  label: string;
  expires_at: string | null;
  file_path: string | null;
};

function badge(expires: string | null, docType: string) {
  if (docType === "siret" || docType === "rc_pro") {
    if (!expires) return "manquant";
  }
  if (!expires) return null;
  const days = Math.round((new Date(expires).getTime() - Date.now()) / 86_400_000);
  if (days < 0) return "expiré";
  if (days <= 7) return "expire bientôt";
  return null;
}

export default function PrestataireDocuments({ workers }: { workers: { id: string; name: string }[] }) {
  const toast = useToast();
  const [workerId, setWorkerId] = useState(workers[0]?.id ?? "");
  const [rows, setRows] = useState<Doc[]>([]);

  const load = useCallback(async () => {
    if (!workerId) return;
    const res = await fetch(`/api/admin/prestataires/${encodeURIComponent(workerId)}/documents`, { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setRows(json.documents ?? []);
  }, [workerId]);

  useEffect(() => {
    void load().catch(() => toast("Documents indisponibles", "warn"));
  }, [load, toast]);

  const upload = async (file: File) => {
    if (!workerId) return;
    const ext = (file.name.split(".").pop()?.toLowerCase() ?? "jpg") as "pdf" | "jpg" | "jpeg" | "png";
    const res = await fetch(`/api/admin/prestataires/${encodeURIComponent(workerId)}/documents`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doc_type: "autre", extension: ext, label: file.name }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Préparation impossible", "warn");
    const put = await fetch(json.signedUrl, { method: "PUT", headers: { "Content-Type": json.contentType }, body: file });
    if (!put.ok) return toast("Envoi échoué", "warn");
    const conf = await fetch(`/api/admin/prestataires/${encodeURIComponent(workerId)}/documents/${json.documentId}/confirm`, {
      method: "POST",
      credentials: "same-origin",
    });
    if (!conf.ok) return toast("Confirmation impossible", "warn");
    toast("Document ajouté");
    await load();
  };

  const hasType = (t: string) => rows.some((d) => d.doc_type === t && d.file_path);

  return (
    <Card title="Documents prestataires" eyebrow="R3">
      <Field label="Prestataire">
        <select className="app-input" value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
          {workers.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </Field>
      <p className="mt-2 text-[12px] text-encre/55">
        SIRET : {hasType("siret") ? "OK" : "manquant"} · RC pro : {hasType("rc_pro") ? "OK" : "manquant"}
      </p>
      <label className="mt-2 inline-block cursor-pointer text-bordeaux underline">
        Envoyer un fichier
        <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      </label>
      <ul className="mt-3 divide-y divide-encre/10 text-[13px]">
        {rows.map((d) => {
          const b = badge(d.expires_at, d.doc_type);
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1">{d.label || d.doc_type}</span>
              {b && <span className="rounded-full bg-bordeaux/10 px-2 py-0.5 text-[11px] text-bordeaux">{b}</span>}
            </li>
          );
        })}
      </ul>
      {workerId && (
        <Button className="mt-2" size="sm" variant="ghost" onClick={() => void load()}>
          Actualiser
        </Button>
      )}
    </Card>
  );
}