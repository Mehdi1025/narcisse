# Rôles et espaces (lot P)

## Base de données

- `public.profiles.role` : `admin` | `employee` (inchangé côté Supabase).
- `public.profiles.worker_id` : identifiant texte/`uuid` d’une ligne `public.workers` pour les comptes prestataires.
- `public.workers` : N prestataires (`first_name`, `last_name`, `active`, `bookable_online`, etc.).

## Application

| Profil app   | Condition DB                         | Route principale   |
|-------------|--------------------------------------|--------------------|
| `admin`     | `role = admin`                       | `/admin`           |
| `prestataire` | `role = employee` + `worker_id`  | `/prestataire`     |

`WorkerId` côté TypeScript est un `string` (tout id worker en base).

## Connexion

- Alias local conservé : `admin` → `admin@narcisse.local`.
- Les prestataires utilisent leur e-mail Supabase (invitation admin).
- `/auth/confirm` : whitelist `next=/compte/mot-de-passe` pour la première connexion après invitation.

## API (résumé)

- Admin : `/api/admin/prestataires`, `/api/admin/absences`, `/api/admin/settings/*`, `/api/admin/clients/*`, `/api/admin/finance/*`, boutique / ateliers existants.
- Public salon : `/api/public/salon/*`, gestion invité `/api/public/salon/manage/[token]` (jeton 048).
- Prestataire : `/api/prestataire/profile`, `/api/prestataire/absences`, salon (`/api/reservations`, `/api/salon/catalog`) via `requirePrestataire()`.

## UI

- **Admin** : pilotage complet (dont gestion prestataires, boutique avec retrait comptoir).
- **Prestataire** : salon uniquement (aujourd’hui, semaine, indisponibilités, notifications) — pas boutique, ateliers ni tâches internes employée.

`/dashboard` redirige vers `/prestataire`.