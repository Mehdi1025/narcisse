# Dette salon — données encore dans le store local (`createSeed` / `localStorage`)

État après lot S (migration 042). Les éléments **non** branchés sur Supabase :

| Zone | Fichiers | Données démo |
|------|----------|----------------|
| Tâches internes | `components/app/admin/Tasks.tsx`, `components/app/worker/Tasks.tsx`, `lib/app/store.tsx` | `tasks` (publish, take, validate) |
| Notifications UI | `components/app/shared.tsx`, header dashboard | `notifications` (toasts métier + seed) |
| Journal activité | écrans admin | `log` |
| Compétences internes (hors boutique) | `Team.tsx` → `toggleSkill` | `skills` sur travailleuses (tâches), non persisté en base |
| Clients fictifs seed | `lib/app/seed.ts` | `clients` de démo (les RDV réels utilisent les clientes créées en base) |

**Déjà en base (lot S)** : réservations (`/api/reservations`), catalogue (`/api/salon/catalog`), indisponibilités (`/api/unavailabilities`), habilitations prestations (`PATCH /api/admin/workers` → `service_ids`), accès boutique (`boutique` dans le même PATCH).

**Hors périmètre immédiat** : migration des tâches, du journal et des notifications métier vers Postgres.