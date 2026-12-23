#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="/var/backups/flymiva"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TS="$(date +%Y%m%d_%H%M%S)"
DB_CONTAINER="flymiva_postgres"
DB_USER="${POSTGRES_USER:-flymiva}"
DB_NAME="${POSTGRES_DB:-flymiva_erp}"
UPLOADS_DIR="/var/lib/flymiva/uploads"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

echo "[$(date -Is)] Starting FlyMiva backup ($TS)..."

# 1. PostgreSQL custom-format dump + readability check
DB_FILE="$BACKUP_DIR/db_${TS}.dump"
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc --no-owner --no-privileges > "$DB_FILE"
chmod 600 "$DB_FILE"
docker exec -i "$DB_CONTAINER" pg_restore --list < "$DB_FILE" > /dev/null
echo "[$(date -Is)] Verified DB backup: $DB_FILE ($(du -h "$DB_FILE" | cut -f1))"

# 2. Private uploads backup (documents, passports, visas, photos)
if [ -d "$UPLOADS_DIR" ]; then
  FILES_FILE="$BACKUP_DIR/uploads_${TS}.tar.gz"
  tar -czf "$FILES_FILE" -C /var/lib/flymiva uploads
  chmod 600 "$FILES_FILE"
  tar -tzf "$FILES_FILE" > /dev/null
  echo "[$(date -Is)] Verified uploads backup: $FILES_FILE ($(du -h "$FILES_FILE" | cut -f1))"
fi

# 3. Config snapshot (excluding plain secret leakage — kept chmod 600)
if [ -d "/opt/flymiva" ]; then
  CFG_FILE="$BACKUP_DIR/config_${TS}.tar.gz"
  tar -czf "$CFG_FILE" -C /opt/flymiva docker-compose.prod.yml .env.production 2>/dev/null || true
  [ -f "$CFG_FILE" ] && chmod 600 "$CFG_FILE"
fi

# 4. Safe retention cleanup (only removes backups older than RETENTION_DAYS)
find "$BACKUP_DIR" -type f -mtime +"$RETENTION_DAYS" -delete
echo "[$(date -Is)] FlyMiva backup completed cleanly."
