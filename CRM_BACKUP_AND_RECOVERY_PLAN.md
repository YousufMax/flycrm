# CRM Backup and Disaster Recovery Plan

**Date:** 2026-12-21  
**Current Infrastructure:** PostgreSQL 18 (local `.pgdata`, port `5433`, `pg_dump` 18 available locally) + Vercel hosting (`flyforeign` / `flyforeign-api`)

## 1. Current Backup State
- **Existing backup artifact:** `backups/fly_foreign_backup.sql` (manual local dump only).
- **Automated scheduled backups:** **NOT CONFIGURED** (**High Risk**).
- **Off-server encrypted storage:** **NOT CONFIGURED** (**High Risk**).
- **Uploaded file-storage backup:** **NOT CONFIGURED** (Vercel `/tmp` is ephemeral).
- **PITR (Point-in-Time Recovery):** Depends on managed PostgreSQL provider (Neon / Supabase / RDS — enable automated daily snapshots + PITR in provider console).

## 2. Target RPO / RTO
- **Target RPO (max data loss):** `≤ 24 hours` (daily automated encrypted backup); `≤ 5–15 minutes` if managed DB PITR is enabled.
- **Target RTO (max recovery time):** `≤ 1 hour` for database restore to clean staging/production DB.

## 3. Manual Verified Backup Procedure (Before Any Migration or Major Release)
```powershell
$ts = Get-Date -Format "yyyyMMdd_HHmmss"
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" `
  --format=custom --no-owner --no-privileges `
  --dbname="$env:DATABASE_URL" `
  --file="backups\fly_foreign_$ts.dump"
# Verify backup archive readability (non-destructive)
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --list "backups\fly_foreign_$ts.dump" | Select-Object -First 20
```

## 4. Recommended Production Backup Strategy (Approval Needed)
1. Enable **managed PostgreSQL automated daily backups + PITR** on the production DB host.
2. Add a daily encrypted `pg_dump` export to off-site object storage (S3 / Cloudflare R2 / Backblaze B2) with 30-day retention & object-lock/versioning.
3. Migrate uploaded documents off Vercel `/tmp` to S3 / R2 / Vercel Blob with versioning enabled so DB and files recover together.
4. Schedule a monthly restore drill into an **isolated staging database** (never overwrite production).
