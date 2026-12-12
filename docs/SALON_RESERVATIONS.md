# Réservations salon

## Cadrage validé

| Sujet | Décision |
|--------|----------|
| Prestations en ligne | **Toutes** les `services` (mentale + physique + sociale) |
| Affectation | Comme la démo : créneau choisi ; **auto `confirmee`** si préférence travailleuse et créneau OK, sinon **`a_affecter`** |
| Cliente | **Nom, téléphone et e-mail obligatoires** |
| Paiement | **V1 sans Stripe** — règlement au salon |
| Comptoir | Création manuelle **admin** dans le dashboard (équivalent démo) |

## Schéma (migrations `001`, `002`, `038+`)

- `workers`, `services`, `clients`, `reservations`, `unavailabilities`
- Tampon entre RDV : **10 min** (`salon_settings.buffer_minutes`)

## API

| Route | Rôle |
|--------|------|
| `GET /api/public/salon/services` | liste prestations |
| `GET /api/public/salon/slots` | créneaux libres (`serviceId`, `date`, `preference` optionnel) |
| `POST /api/public/salon/book` | réservation en ligne + e-mail |
| `GET /api/reservations` | admin (toutes) / employée (les siennes) |
| `POST /api/reservations` | admin — comptoir |
| `PATCH /api/reservations/[id]` | admin (affecter, annuler, statut) / employée (statut sur les siennes) |

## Déploiement

1. Exécuter **`038_salon_reservations.sql`** après `037`.
2. Dashboard : réservations via `GET /api/reservations` ; **workers / services** via `GET /api/salon/catalog` (alignés avec `/api/public/salon/*`).
3. **Rappel J-1** : migration `039`, même cron que ateliers (`/api/cron/workshop-reminders` → `salon` + `workshops`).
4. **Annulation** : pas en ligne ; page [`/reserver/annuler`](/reserver/annuler) + consigne dans e-mails (`lib/salon/cancellationNotice.ts`).