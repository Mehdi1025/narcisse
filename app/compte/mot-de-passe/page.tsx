import type { Metadata } from "next";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function MotDePassePage() {
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="font-serif text-[32px]">Nouveau mot de passe</h1>
      <p className="mt-2 text-[14px] text-encre/65">Choisissez un nouveau mot de passe pour votre compte Narcisse.</p>
      <ForgotPasswordForm />
    </div>
  );
}