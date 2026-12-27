# Checklist production urgente

## Migrations Supabase (ordre)

Exécuter dans le SQL Editor, **dans l’ordre** :

1. `019_worker_shop_orders.sql`
2. `020_pg_cron_release_stock.sql` — puis activer l’extension **pg_cron** (Database → Extensions) si absent
3. `021_security_hardening.sql`
4. `022_stock_integrity.sql`
5. `023_legal_consent.sql`
6. `024_boutique_skill_fix.sql` — **bloquant** accès travailleuses boutique
7. `025_shop_cancel_restore_email.sql`
8. `026_products_archive.sql`
9. `027_rate_limit.sql`
10. `028_shipping_email_tracking.sql`
11. `029_worker_shipping_orders.sql` — livraisons sur le dashboard employée
12. `030_cancel_stripe_race.sql` — annulation admin vs paiement Stripe tardif
13. `031_shop_shipping_note_refund.sql` — `shipping_note` (e-mail expédition), `refunding` + Payment Intent, RPC employée / paiement
14. `032_workshop_paid_registration_enum.sql` — **Run seul** (valeur enum `pending_payment`)
15. `033_workshop_paid_registration.sql` — tarif atelier + RPC inscription payante Stripe
16. `034_workshop_confirmation_email.sql` — `confirmation_email_sent_at` (e-mail inscription atelier)
17. `035_workshop_paid_waitlist.sql` — liste d'attente payante + promotion auto
18. `036_workshop_registration_refund.sql` — `stripe_payment_intent_id`, `refunded_at`, confirm RPC à 3 args
19. `037_workshop_reminder_email.sql` — `reminder_email_sent_at`, RPC rappel J-1
20. `038_salon_reservations.sql` — e-mail cliente, RLS employée, RPC réservation salon
21. `039_salon_reminder_email.sql` — rappel J-1 rendez-vous `confirmee`
22. **`040_shop_audit_fixes.sql`** — EXECUTE sur RPC security definer, `refunded_at` commandes, rate limit, `ORDER_CANCELLED`
23. **`041_rls_helpers_execute.sql`** — rétablit EXECUTE `authenticated` sur helpers RLS (`is_admin`, etc.)
24. **`042_salon_hardening.sql`** — validation créneaux, verrous, exclusion, transitions, absences RLS — **déjà en prod** (SQL appliqué) ; **code** aligné après merge `lot-s` → `main` (déploiement Vercel **sans** nouvelle migration).

25. **`043_admin_prestataires.sql`** puis **`044_salon_prestataires_n.sql`** — lot P (merge `main`, code + migrations alignés). Voir `docs/ARCHITECTURE_ROLES.md`. Appliquer en prod avec `npm run db:apply-043-044` (pré-contrôle chevauchements inclus).

26. **`045_grants_service_role.sql`** — **obligatoire** après 043/044 sur ce projet Supabase : `GRANT` complets + `ALTER DEFAULT PRIVILEGES` pour `service_role` sur `public` (routes admin / webhooks via `createAdminClient`). Sans 045 : `permission denied for table workers` à l’invitation prestataire et sur `workshops`. Idempotent. Contrôle intégré en fin de fichier. Appliquer avec `npm run db:apply-045` (affiche projet / hôte / WARNING Postgres) ou coller le fichier dans le SQL Editor.

27. **Lot Q (branche `lot-q`, pas sur `main` / pas en prod tant que non validé)** — enchaîner **`046_settings_services.sql`** → **`049_salon_finance_entries.sql`** (+ `sql_tests` associés). Vérification locale : `npm run db:apply-migrations-local` (Embedded PG, 001→049). Ne pas appliquer en prod sans revue : paramètres salon, CRM clientes, jeton `/reserver/gerer/[token]`, `finance_entries`.

28. **Lot R (branche `lot-r`)** — **`050_expenses_charges.sql`** → **`053_treasury_obligations.sql`** (+ `sql_tests`). Prod : **`npm run db:apply-050-053`** (contrôle des buckets `justificatifs` / `prestataires` en fin de script). Vérif locale : `npm run db:apply-migrations-local`. **Cron Vercel** (`vercel.json`, inchangé) : `GET /api/cron/workshop-reminders` — rappels ateliers et salon J-1, alertes expiration documents prestataires et rappels d’échéances (`/api/cron/daily` existe comme alias de même logique, non planifié).

### Purge données de démo (prod, catalogue réel conservé)

Quand : **après** 043/044 et déploiement lot P, **avant** la bascule prestataires (`retire-legacy-workers.mjs`) ou la recette sur une base encore remplie de RDV / commandes / ateliers fictifs.

Prérequis :

- `.env.local` : `DIRECT_URL` ou `SUPABASE_DB_PASSWORD` (connexion **postgres** — nécessaire pour remettre `stock_on_hand` / `stock_reserved` sans déclencher `products_protect_stock`).
- Pour `--apply` uniquement : `SUPABASE_SERVICE_ROLE_KEY` (suppression Auth des comptes legacy **lina** / **t2** après le COMMIT SQL).

**Toujours** lancer d’abord la simulation (ROLLBACK, aucune modification) :

```bash
npm run db:purge-demo
```

Vérifier le rapport : comptes par table, stock avant/après (cible = physique actuel moins ventes test, puis un mouvement `inventaire` par produit). Si OK :

```bash
npm run db:purge-demo -- --apply
```

Sauvegarde Supabase recommandée avant `--apply`. En cas d’échec SQL, la transaction entière est annulée. Si `retire-legacy-workers.mjs --apply` a déjà supprimé lina/t2, l’étape Auth du purge ne fait rien (message explicite).

**Conservé** : `services`, `products`, `shop_settings`, admin, prestataires créés depuis l’admin (workers ≠ lina/t2 + leurs profils Auth).

> **042 déjà faite** — le contrôle ci-dessous ne sert qu’en cas de ré-application sur une autre base :

> **Avant 042 — contrôle chevauchements (obligatoire)** :

```sql
select string_agg(distinct a.id::text || '<>' || b.id::text, ', ')
from public.reservations a
join public.reservations b
  on a.worker_id is not null and b.worker_id is not null
 and a.worker_id = b.worker_id and a.id < b.id
 and a.status in ('confirmee', 'en_cours') and b.status in ('confirmee', 'en_cours')
 and tstzrange(a.start_at, a.end_at, '[)') && tstzrange(b.start_at, b.end_at, '[)');
```

> **`chevauchements` = NULL** → OK. Ensuite **ne pas** coller toute la 042 d’un coup dans le SQL Editor : l’éditeur coupe souvent sur les `;` **à l’intérieur** des blocs `do $$` et `create function`, ce qui produit `syntax error at or near "if"` (ligne 19).

### Appliquer la 042 dans le SQL Editor (sans CLI)

**Requêtes prêtes** : dossier [`supabase/migrations/sql_editor/`](../supabase/migrations/sql_editor/) — ouvrir chaque fichier, tout coller, **Run**, dans l’ordre :

| Fichier | Action |
|---------|--------|
| `042_00_preco_chevauchements.sql` | optionnel si déjà `null` |
| `042_01_ddl.sql` | … |
| `042_02` … `042_10_grants.sql` | une requête par fichier |
| `042_11_verif.sql` | contrôle final |

1. **Extensions** : activer **`btree_gist`** avant `042_01_ddl.sql` si besoin.
2. Ne pas exécuter `042_salon_hardening.sql` en un seul copier-coller dans l’éditeur.

> **Ne pas exécuter** `supabase/migrations/_obsolete/032_workshop_paid_registration.sql` (remplacé par 032 enum + 033).

### Vérifications SQL rapides

```sql
-- Compétence boutique pour une employée connectée (tester après connexion JWT)
select public.has_boutique_skill();

-- pg_cron job réservation expirée
select * from cron.job where jobname like '%stock%' or command like '%release_expired%';

-- Colonnes légales / e-mail
select column_name from information_schema.columns
  where table_name = 'shop_orders' and column_name in (
    'cgv_version', 'pickup_ready_email_sent_at', 'confirmation_email_sent_at', 'shipped_email_sent_at', 'refunded_at'
  );
```

### Droits EXECUTE sur les RPC sensibles (après 040 puis **041**)

```sql
select
  routine_name,
  grantee,
  privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in (
    'complete_shop_order_payment',
    'confirm_workshop_registration_payment',
    'start_paid_workshop_registration',
    'cancel_workshop_registration_pending',
    'renumber_workshop_waitlist',
    'promote_workshop_waitlist',
    'list_workshop_reminder_registration_ids',
    'list_salon_reminder_reservation_ids',
    'create_salon_reservation',
    'restore_stock_for_paid_order',
    'register_for_workshop',
    'employee_list_shop_orders',
    'employee_transition_shop_order',
    'has_boutique_skill',
    'assign_salon_reservation',
    'salon_can_assign_worker',
    'salon_buffer_minutes',
    'check_rate_limit',
    'is_admin',
    'is_employee',
    'current_worker_id',
    'current_app_role'
  )
order by routine_name, grantee;
```

**Attendu (résumé)**

| Fonction | Rôles autorisés |
|----------|-----------------|
| `complete_shop_order_payment`, `restore_stock_for_paid_order`, `check_rate_limit`, `register_for_workshop`, `start_paid_workshop_registration`, `confirm_workshop_registration_payment`, `cancel_workshop_registration_pending`, `renumber_workshop_waitlist`, `promote_workshop_waitlist`, `list_workshop_reminder_registration_ids`, `list_salon_reminder_reservation_ids`, `create_salon_reservation` | `service_role` uniquement |
| `employee_list_shop_orders`, `employee_transition_shop_order`, `has_boutique_skill`, `assign_salon_reservation`, `salon_can_assign_worker`, `salon_buffer_minutes` | `authenticated` (+ `service_role` pour l’API serveur) |
| `is_admin`, `is_employee`, `current_worker_id`, `current_app_role` | `authenticated`, `service_role` (pas `anon` / `public`) |
| `anon` / `public` | **aucune** des fonctions ci-dessus |

**Recette sécurité (clé anon)** : les appels RPC `confirm_workshop_registration_payment` et `create_salon_reservation` depuis le client Supabase anon doivent échouer avec « permission denied ».

## Auth Supabase (dashboard)

- **Sign up** : désactivé pour le public
- Confirm email : selon politique choisie
- Mots de passe de démo : changés en prod (`npm run passwords:demo` ne doit plus servir en prod)
- **Connexion admin** : alias **`admin`** → `admin@narcisse.local` (inchangé). Ce domaine ne reçoit pas les e-mails (recovery, etc.) : avant d’activer le « mot de passe oublié » en prod, passer à un **vrai e-mail** avec le script ci-dessous (à lancer plus tard, pas obligatoire tant que l’admin reste sur `@narcisse.local`).

```bash
# .env.local : ADMIN_LOGIN_EMAIL=<vrai e-mail> (cible du script uniquement)
node scripts/set-admin-email.mjs        # simulation
node scripts/set-admin-email.mjs --apply
```

Met à jour Supabase Auth (`email_confirm: true`) et `profiles.username`. Penser ensuite à aligner l’alias de login si vous changez la politique côté code. Alternative manuelle : *Authentication → Users*.

### Smoke test après déploiement lot-s (code = 042)

1. Lina ou T2 : **Commencer** puis **Terminer** un RDV du jour (RPC transition, plus de PATCH direct).
2. Réservation **en ligne** de test : message FR, créneaux heure Paris, 409 si créneau pris.

## Variables d’environnement

- `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`
- `RESEND_API_KEY` + `EMAIL_FROM` (domaine vérifié)
- `NEXT_PUBLIC_SITE_URL`
- **`ADMIN_LOGIN_EMAIL`** (local / script) — e-mail cible de `scripts/set-admin-email.mjs` (optionnel tant que l’admin reste sur `admin@narcisse.local`)
- `CRON_SECRET` — autorise `GET /api/cron/workshop-reminders` (Vercel Cron + test manuel `Authorization: Bearer …`)
- Boutique livraison : laisser **`SHOP_SHIPPING_ENABLED`** et **`NEXT_PUBLIC_SHOP_SHIPPING_ENABLED`** vides en production tant que les CGV livraison ne sont pas prêtes (les deux à `1` pour activer).

## À faire côté exploitant (Adam)

1. Remplir `content/legal.ts`
2. Médiateur de la consommation
3. Resend + domaine
4. Prix, photos, stocks réels
5. Relire les textes juridiques avant `sk_live_`

## Stripe

- Webhook : `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed`, `checkout.session.async_payment_succeeded`, **`charge.refunded`**
- Checkout boutique : `payment_method_types: ["card"]` (Apple Pay / Google Pay via carte — pas de SEPA asynchrone)
- Activer les e-mails client « Successful payments » en complément (optionnel)

## Recette salon (042, mode test, 2 navigateurs si besoin)

1. Créneau passé ou 03:00 Paris → **400**
2. Deux réservations simultanées même créneau (préférence Lina) → une **200**, une **409**
3. Sans préférence → **confirmee** + travailleuse affectée
4. E-mail cliente existante + autre nom/tél → fiche cliente inchangée, `note` complétée
5. Absence Lina validée admin → créneaux indispos, RDV touchés en **a_affecter**
6. Annulation admin → e-mail d'annulation **une seule fois**
7. Clé **anon** : pas d'EXECUTE sur les RPC `security definer` métier (cf. tableau droits 040)

## Audit boutique — déjà livré avant 040 (030–031)

Sans nouveau commit code dédié : expiration session + garde paiement commande annulée (`030`), `shipping_note` / Payment Intent / statut `refunding` (`031`), échappement HTML e-mails, séparation note expédition / journal interne.
