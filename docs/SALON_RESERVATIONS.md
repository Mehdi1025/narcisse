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
2. Dashboard : réservations chargées via `GET /api/reservations` (`lib/app/store.tsx` + `lib/app/reservationsApi.ts`). Tâches / indispos restent en démo locale.
3. Remplacer le placeholder **`/reserver`** par le parcours public.