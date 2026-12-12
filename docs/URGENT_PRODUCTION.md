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

### Vérifications SQL rapides

```sql
-- Compétence boutique pour une employée connectée (tester après connexion JWT)
select public.has_boutique_skill();

-- pg_cron job réservation expirée
select * from cron.job where jobname like '%stock%' or command like '%release_expired%';

-- Colonnes légales / e-mail
select column_name from information_schema.columns
  where table_name = 'shop_orders' and column_name in (
    'cgv_version', 'pickup_ready_email_sent_at', 'confirmation_email_sent_at', 'shipped_email_sent_at'
  );
```

## Auth Supabase (dashboard)

- **Sign up** : désactivé pour le public
- Confirm email : selon politique choisie
- Mots de passe de démo : changés en prod (`npm run passwords:demo` ne doit plus servir en prod)

## Variables d’environnement

- `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`
- `RESEND_API_KEY` + `EMAIL_FROM` (domaine vérifié)
- `NEXT_PUBLIC_SITE_URL`
- `CRON_SECRET` — autorise `GET /api/cron/workshop-reminders` (Vercel Cron + test manuel `Authorization: Bearer …`)

## À faire côté exploitant (Adam)

1. Remplir `content/legal.ts`
2. Médiateur de la consommation
3. Resend + domaine
4. Prix, photos, stocks réels
5. Relire les textes juridiques avant `sk_live_`

## Stripe

- Webhook : `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed`, `checkout.session.async_payment_succeeded`
- Checkout limité à `card` (évite SEPA/virement asynchrone vs réservation 30 min)
- Activer les e-mails client « Successful payments » en complément (optionnel)