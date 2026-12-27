# Applique la migration 042 salon (fichiers sql_editor/) via psql.
# L’éditeur SQL Supabase coupe sur les « ; » — psql, non.
#
# Usage (une fois) :
#   $env:DATABASE_URL = "postgresql://postgres.[ref]:[MOT_DE_PASSE]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
#   # ou URI « direct » port 5432 depuis Supabase → Settings → Database → Connection string
#   .\scripts\apply-042-sql-editor.ps1
#
# Prérequis : psql dans le PATH (PostgreSQL client, ou Scoop: scoop install postgresql)

$ErrorActionPreference = "Stop"

if (-not $env:DATABASE_URL) {
  Write-Host "Définis DATABASE_URL (chaîne postgres complète)." -ForegroundColor Red
  Write-Host "Supabase → Project Settings → Database → Connection string → URI (mot de passe encodé si besoin)."
  exit 1
}

$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root "supabase\migrations\sql_editor"

$files = @(
  "042_01_ddl.sql",
  "042_02_salon_normalize_phone.sql",
  "042_03_salon_validate_online_slot.sql",
  "042_04_salon_pick_auto_worker.sql",
  "042_05_create_salon_reservation.sql",
  "042_06_assign_salon_reservation.sql",
  "042_07_transition_salon_reservation.sql",
  "042_08_unavailabilities_policies.sql",
  "042_09_list_salon_reminder.sql",
  "042_10_grants.sql",
  "042_11_verif.sql"
)

$psql = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psql) {
  Write-Host "psql introuvable. Installe le client PostgreSQL ou utilise Supabase CLI:" -ForegroundColor Yellow
  Write-Host "  npx supabase db execute --db-url `"$($env:DATABASE_URL)`" -f chemin\fichier.sql"
  exit 1
}

foreach ($name in $files) {
  $path = Join-Path $dir $name
  if (-not (Test-Path $path)) {
    Write-Host "Fichier manquant: $path" -ForegroundColor Red
    exit 1
  }
  Write-Host ">>> $name" -ForegroundColor Cyan
  & psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f $path
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Échec sur $name" -ForegroundColor Red
    exit $LASTEXITCODE
  }
}

Write-Host "042 terminée." -ForegroundColor Green