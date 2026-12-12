import type { Metadata } from "next";
import Link from "next/link";
import { salonCancellationShort } from "@/lib/salon/cancellationNotice";
import Header from "@/components/sections/Header";
import Footer from "@/components/sections/Footer";

export const metadata: Metadata = {
  title: "Modifier ou annuler un rendez-vous — Narcisse",
  description: "Comment modifier ou annuler votre rendez-vous au salon Narcisse.",
};

export default function Page() {
  return (
    <>
      <Header />
      <main className="bg-papier pt-28 text-encre md:pt-32">
        <section className="mx-auto max-w-[640px] px-6 pb-24 md:px-12">
          <p className="eyebrow text-bordeaux">Rendez-vous</p>
          <h1 className="display mt-3 text-[clamp(28px,4vw,40px)]">Modifier ou annuler</h1>
          <p className="mt-6 text-[15px] leading-relaxed text-gris/85">{salonCancellationShort()}</p>
          <p className="mt-4 text-[14px] leading-relaxed text-gris/75">
            Merci de nous indiquer votre nom, la date du rendez-vous et la prestation réservée. Nous ne proposons pas
            encore d&apos;annulation en ligne autonome : l&apos;équipe traite chaque demande manuellement.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/reserver" className="btn btn-soft">
              <span className="btn-label">Prendre rendez-vous</span>
            </Link>
            <Link href="/" className="btn btn-ghost">
              <span className="btn-label">Accueil</span>
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}