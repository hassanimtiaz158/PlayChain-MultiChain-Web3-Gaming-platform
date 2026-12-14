#!/usr/bin/env bash
set -euo pipefail

CONTAINER="${POSTGRES_CONTAINER:-playchain-postgres}"
USER_NAME="${POSTGRES_USER:-playchain}"
DB_NAME="${POSTGRES_DB:-playchain_dev}"
STAMP="$(date +%Y%m%d_%H%M%S)"
FILE="backups/playchain_${STAMP}.dump"

mkdir -p backups
docker exec "$CONTAINER" pg_dump -U "$USER_NAME" -d "$DB_NAME" -Fc > "$FILE"
echo "Backup written to $FILE"
