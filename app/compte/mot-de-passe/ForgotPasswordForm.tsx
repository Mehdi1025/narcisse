"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Au moins 8 caractères.");
      return;
    }
    if (password !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setPending(true);
    const supabase = createClient();
    const { error: upErr } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (upErr) {
      setError(upErr.message);
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <p className="mt-8 text-[14px] text-sauge-fonce">
        Mot de passe enregistré. Vous pouvez vous connecter depuis la page de connexion.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-4">
      <label className="block text-sm">
        <span className="text-encre/70">Nouveau mot de passe</span>
        <input type="password" className="mt-1 w-full rounded-xl border border-encre/15 px-3 py-2.5" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
      </label>
      <label className="block text-sm">
        <span className="text-encre/70">Confirmation</span>
        <input type="password" className="mt-1 w-full rounded-xl border border-encre/15 px-3 py-2.5" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} autoComplete="new-password" />
      </label>
      {error && <p className="text-sm text-bordeaux">{error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-full bg-encre py-3 text-sm text-ivoire disabled:opacity-60">
        {pending ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}