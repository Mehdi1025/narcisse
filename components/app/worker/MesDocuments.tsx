"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/lib/app/store";
import { Button, Card } from "../ui";

type Doc = {
  id: string;
  doc_type: string;
  label: string;
  expires_at: string | null;
  file_path: string | null;
  uploaded_by: string;
};

export default function MesDocuments() {
  const toast = useToast();
  const [rows, setRows] = useState<Doc[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/prestataire/documents", { credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    setRows(json.documents ?? []);
  }, []);

  useEffect(() => {
    void load().catch(() => toast("Documents indisponibles", "warn"));
  }, [load, toast]);

  const upload = async (file: File) => {
    const ext = (file.name.split(".").pop()?.toLowerCase() ?? "jpg") as "pdf" | "jpg" | "jpeg" | "png";
    const res = await fetch("/api/prestataire/documents", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doc_type: "autre", extension: ext, label: file.name }),
    });
    const json = await res.json();
    if (!res.ok) return toast(json.error ?? "Préparation impossible", "warn");
    const put = await fetch(json.signedUrl, { method: "PUT", headers: { "Content-Type": json.contentType }, body: file });
    if (!put.ok) return toast("Envoi échoué", "warn");
    const conf = await fetch(`/api/prestataire/documents/${json.documentId}/confirm`, { method: "POST", credentials: "same-origin" });
    if (!conf.ok) return toast("Confirmation impossible", "warn");
    toast("Document envoyé");
    await load();
  };

  return (
    <Card title="Mes documents" eyebrow="Dossier">
      <label className="mb-3 inline-block cursor-pointer text-bordeaux underline">
        Ajouter un fichier
        <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
      </label>
      <ul className="divide-y divide-encre/10 text-[13px]">
        {rows.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="flex-1">{d.label || d.doc_type}</span>
            {d.expires_at && <span className="text-encre/55">exp. {d.expires_at}</span>}
            {!d.file_path && <span className="text-bordeaux">incomplet</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}