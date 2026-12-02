import Link from "next/link";
import Header from "@/components/sections/Header";
import Footer from "@/components/sections/Footer";

type Props = { searchParams: Promise<{ statut?: string; atelier?: string }> };

export default async function AtelierMerciPage({ searchParams }: Props) {
  const q = await searchParams;
  const waitlist = q.statut === "waitlist";
  const title = q.atelier?.trim();

  return (
    <>
      <Header />
      <main className="bg-papier pt-28 text-encre md:pt-32">
        <div className="mx-auto max-w-lg px-6 py-16 text-center md:px-12">
          <p className="eyebrow text-bordeaux">Atelier</p>
          <h1 className="display mt-4 text-[clamp(32px,5vw,48px)]">Merci pour votre inscription</h1>
          {title && <p className="mt-4 text-[15px] text-gris/80">{title}</p>}
          <p className="mt-6 text-[15px] leading-relaxed text-gris/80">
            {waitlist
              ? "Votre paiement est bien enregistré. L'atelier est complet : vous êtes en liste d'attente. Nous vous contacterons si une place se libère."
              : "Votre paiement est confirmé et votre place est réservée. À très bientôt chez Narcisse."}
          </p>
          <Link href="/ateliers" className="btn btn-fill mt-10 inline-flex">
            <span className="btn-label">Retour aux ateliers</span>
          </Link>
        </div>
      </main>
      <Footer base="/" />
    </>
  );
}