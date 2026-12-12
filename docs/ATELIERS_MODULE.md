# Module Ateliers & événements (santé sociale)

## Parcours

1. **Travailleuse** (`/dashboard` → **Ateliers**) : crée un brouillon (titre, description, dates, places, lieu, **tarif €**) → **Envoyer à l'admin**. Tarif 0 € = inscription gratuite ; sinon paiement Stripe avant confirmation.
2. **Admin** (`/admin` → **Événements**) : filtre **À valider** → **Publier sur le site** ou **Refuser** (note optionnelle).
3. **Public** : `/ateliers` — liste des ateliers publiés → **Réserver une place** (inscription ou liste d'attente si complet).
4. **Jour J** : admin (ou travailleuse sur ses ateliers publiés) → inscriptions → **Présent·e**.

## Base Supabase

Exécuter dans l’ordre : `010_workshops.sql`, `011_workshops_grants.sql`, `012_admin_workshops_rpc.sql` :

- `010` — schéma
- `011` — GRANT (corrige permission denied)
- `012` — RPC validation admin (liste + publier/refuser)

- Tables `workshops`, `workshop_registrations`
- Statuts atelier : `draft` → `pending` → `published` | `rejected` | `cancelled`
- RPC `register_for_workshop` (places + file d'attente)

## API

| Route | Rôle |
|--------|------|
| `GET/POST /api/workshops` | employée (siennes) / admin (toutes) |
| `PATCH /api/workshops/[id]` | employée (brouillon) / admin |
| `POST /api/workshops/[id]/submit` | employée → `pending` |
| `POST /api/admin/workshops/[id]/review` | `publish` \| `reject` |
| `GET /api/workshops/[id]/registrations` | admin / proposante |
| `PATCH /api/admin/workshops/registrations/[id]` | présence, annulation (`cancelled` → remboursement Stripe si payé, promotion liste d'attente) |
| `POST /api/public/workshops/[id]/register` | anonyme |

Migrations **`032_workshop_paid_registration_enum.sql`** puis **`033_workshop_paid_registration.sql`** : `price_cents`, `pending_payment`, webhook Stripe (`metadata.kind = workshop`).

Migration **`034_workshop_confirmation_email.sql`** : e-mail Resend après inscription (gratuit ou payé), idempotent.

Migration **`035_workshop_paid_waitlist.sql`** : inscription payante même si complet → waitlist après paiement ; promotion + e-mail si annulation admin.

Migration **`036_workshop_registration_refund.sql`** : remboursement Stripe à l’annulation admin.

Migration **`037_workshop_reminder_email.sql`** : e-mail rappel **J-1** (inscriptions `registered`) via Vercel Cron `0 7 * * *` → `/api/cron/workshop-reminders`.

| `GET /api/workshops/[id]/registrations/export` | admin ou proposante — CSV présences (séparateur `;`, UTF-8 BOM) |

## Évolutions possibles

- Rappel J-1 liste d'attente si promu la veille (déjà couvert par e-mail confirmation promo)