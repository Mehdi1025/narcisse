"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { dashboardForProfile } from "@/lib/auth/login";
import { profileFromRow } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/app/types";

export default function ForgotPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError("Au moins 10 caractères.");
      return;
    }
    if (password !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setPending(true);
    const supabase = createClient();
    const { error: upErr } = await supabase.auth.updateUser({ password });
    if (upErr) {
      setPending(false);
      setError(upErr.message);
      return;
    }
    const me = await fetch("/api/auth/me", { credentials: "same-origin" });
    const body = (await me.json()) as { profile?: Profile };
    const appProfile = me.ok && body.profile ? body.profile : null;
    setPending(false);
    if (appProfile) {
      router.replace(dashboardForProfile(appProfile));
      router.refresh();
      return;
    }
    router.replace("/login");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="mt-8 space-y-4">
      <label className="block text-sm">
        <span className="text-encre/70">Nouveau mot de passe</span>
        <input type="password" className="mt-1 w-full rounded-xl border border-encre/15 px-3 py-2.5" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} autoComplete="new-password" />
      </label>
      <label className="block text-sm">
        <span className="text-encre/70">Confirmation</span>
        <input type="password" className="mt-1 w-full rounded-xl border border-encre/15 px-3 py-2.5" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={10} autoComplete="new-password" />
      </label>
      {error && <p className="text-sm text-bordeaux">{error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-full bg-encre py-3 text-sm text-ivoire disabled:opacity-60">
        {pending ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}