# 044 — correctifs audit lot-s (à intégrer dans `044_salon_prestataires_n.sql`)

1. **`transition_salon_reservation`** — supprimer le recontrôle `salon_can_assign_worker` sur `en_cours` / `terminee`. Le créneau est validé à l’affectation ; l’exclusion `reservations_no_overlap` reste le filet.

2. **`create_salon_reservation`** (comptoir + préférence) — même `pg_advisory_xact_lock(hashtext('salon_worker_' || …))` que en ligne.  
   **`mapSalonRpcError`** — mapper aussi SQLSTATE `23P01` / message `reservations_no_overlap` → `CRENEAU_INDISPONIBLE` (HTTP 409).

3. **Note « Coordonnées saisies en ligne »** — `trim(both E'\n ' from …)` au lieu de `trim()` seul (éviter le saut de ligne en tête).

4. **Lot P N prestataires** (prévu) — `salon_can_assign_worker` / `salon_pick_auto_worker` : `workers.active`, `bookable_online` (en ligne), verrous sur toutes les candidates triées par `id`.