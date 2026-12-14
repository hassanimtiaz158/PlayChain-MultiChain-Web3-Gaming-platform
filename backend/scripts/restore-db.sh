#!/usr/bin/env bash
set -euo pipefail

FILE="${1:?usage: restore-db.sh <backup-file>}"
CONTAINER="${POSTGRES_CONTAINER:-playchain-postgres}"
USER_NAME="${POSTGRES_USER:-playchain}"
DB_NAME="${POSTGRES_DB:-playchain_dev}"

if [ ! -f "$FILE" ]; then
  echo "Backup file not found: $FILE" >&2
  exit 1
fi

docker exec -i "$CONTAINER" pg_restore -U "$USER_NAME" -d "$DB_NAME" --clean --if-exists < "$FILE"
echo "Restored $FILE into $DB_NAME"
