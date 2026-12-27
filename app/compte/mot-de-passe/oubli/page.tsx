"use client";

import Link from "next/link";
import { useState } from "react";

export default function OubliMotDePassePage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/auth/mot-de-passe-oublie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = await res.json();
      if (!res.ok && res.status !== 429) {
        setError(json.error ?? "Erreur");
      } else {
        setSent(true);
      }
    } catch {
      setError("Erreur réseau");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-serif text-[32px]">Mot de passe oublié</h1>
      <p className="mt-2 text-[14px] text-encre/65">Indiquez l&apos;e-mail du compte. Nous vous enverrons un lien si le compte existe.</p>
      {sent ? (
        <p className="mt-8 text-[14px] text-sauge-fonce">Si un compte existe pour cet e-mail, un lien vous a été envoyé.</p>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block text-sm">
            <span className="text-encre/70">E-mail</span>
            <input type="email" className="mt-1 w-full rounded-xl border border-encre/15 px-3 py-2.5" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          {error && <p className="text-sm text-bordeaux">{error}</p>}
          <button type="submit" disabled={pending} className="w-full rounded-full bg-encre py-3 text-sm text-ivoire disabled:opacity-60">
            {pending ? "Envoi…" : "Recevoir un lien"}
          </button>
        </form>
      )}
      <p className="mt-6 text-center text-[13px]">
        <Link href="/login" className="text-bordeaux underline-offset-2 hover:underline">
          Retour à la connexion
        </Link>
      </p>
    </div>
  );
}