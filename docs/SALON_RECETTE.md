# Recette salon — prod test

Prérequis : migrations **038** et **039**, `RESEND_API_KEY` + `EMAIL_FROM` sur Vercel, migrations exécutées sur Supabase.

## 1. Réservation en ligne + e-mail confirmation

1. Ouvrir [https://narcisse-hazel.vercel.app/reserver](https://narcisse-hazel.vercel.app/reserver)
2. Choisir une prestation, un **jour ouvré lun–sam** (pas le dimanche — horaires équipe), un créneau, nom / téléphone / **e-mail de test**.
3. Valider → message merci + lien annulation.
4. Vérifier boîte mail : **Rendez-vous confirmé** ou **en attente** (`a_affecter`).
5. **Dashboard** → Réservations : la ligne apparaît (rafraîchir la page si besoin).
6. Si `a_affecter` : affecter une travailleuse → second e-mail de confirmation possible (ré-envoi admin ci-dessous).

### API (smoke test sans navigateur)

```powershell
# Services
curl.exe -s https://narcisse-hazel.vercel.app/api/public/salon/services

# Créneaux (adapter serviceId et date)
curl.exe -s "https://narcisse-hazel.vercel.app/api/public/salon/slots?serviceId=visage&date=2026-12-15"

# Réserver (adapter startAt ISO du créneau choisi)
curl.exe -s -X POST https://narcisse-hazel.vercel.app/api/public/salon/book -H "Content-Type: application/json" -d "{\"full_name\":\"Recette Test\",\"phone\":\"0600000001\",\"email\":\"VOTRE_EMAIL@test.com\",\"serviceId\":\"visage\",\"startAt\":\"2026-12-15T09:00:00.000Z\",\"preference\":null}"
```

## 2. Comptoir admin

1. Se connecter admin → **Réservations** → **Réservation au comptoir** (nom, téléphone, e-mail obligatoires).
2. Même contrôles dashboard + e-mail.

## 3. Rappel J-1 (simulation)

Le cron quotidien envoie les rappels pour les RDV **`confirmee`** dont la date est **demain** (fuseau `Europe/Paris`).

### Option A — RDV réelle demain

1. Créer ou garder une réservation **confirmee** avec `start_at` demain (après affectation).
2. Vérifier : `reminder_email_sent_at` est NULL.
3. Lancer le cron (ou attendre 08h Paris) :

```powershell
curl.exe -s -H "Authorization: Bearer VOTRE_CRON_SECRET" https://narcisse-hazel.vercel.app/api/cron/workshop-reminders
```

Réponse attendue : `"salon": { "candidates": 1, "sent": 1, ... }` (si Resend OK).

### Option B — Forcer le rappel (recette immédiate)

1. Dans Supabase SQL, repérer l’id de la réservation test (`confirmee`) :

```sql
select id, status, start_at, reminder_email_sent_at
from reservations
order by created_at desc
limit 5;
```

2. Depuis le navigateur **connecté admin** (session cookie), ou `curl` avec cookies de session :

```http
POST /api/admin/salon/reservations/<UUID>/send-reminder
Content-Type: application/json
{}
```

`force` est activé par défaut (réinitialise `reminder_email_sent_at` puis envoie).

3. Ré-envoi confirmation si besoin :

```http
POST /api/admin/salon/reservations/<UUID>/send-confirmation
Content-Type: application/json
{"force": true}
```

### SQL — placer un RDV « demain » pour le cron

```sql
-- Remplace <id> par l'UUID de la réservation de test (déjà confirmee de préférence)
update reservations
set
  start_at = ((date_trunc('day', now() at time zone 'Europe/Paris') + interval '1 day') at time zone 'Europe/Paris') + interval '10 hours',
  end_at = ((date_trunc('day', now() at time zone 'Europe/Paris') + interval '1 day') at time zone 'Europe/Paris') + interval '11 hours',
  status = 'confirmee',
  reminder_email_sent_at = null
where id = '<id>';
```

Puis cron ou `send-reminder` admin.

## 4. Annulation (parcours cliente)

1. E-mail ou page merci → lien **/reserver/annuler**.
2. Admin annule en dashboard → statut `annulee`, disparaît des vues actives.

## Smoke test automatisé (déjà validé sur prod test)

| Appel | Résultat attendu |
|--------|------------------|
| `GET /api/public/salon/services` | 9 prestations |
| `GET /api/public/salon/workers` | Lina + Travailleuse 2 |
| `GET .../slots?serviceId=visage&date=2026-12-15` (lundi) | liste de créneaux |
| `GET .../slots?...&date=2026-12-13` (dimanche) | `slots: []` (normal) |
| `POST /api/public/salon/book` | `{ reservation: { id, status } }` |

Exemple réponse book : `status: a_affecter` → affecter en admin puis tester le rappel.

## Checklist OK / KO

| Étape | OK |
|-------|-----|
| `/reserver` charge prestations + praticiennes | |
| Créneaux retournés pour date + prestation | |
| `book` crée ligne Supabase | |
| E-mail confirmation reçu | |
| Dashboard liste + affectation | |
| Rappel J-1 (cron ou admin `send-reminder`) | |
| `/reserver/annuler` accessible | |