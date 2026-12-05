#!/usr/bin/env bash
# Usage: ./restore.sh <backup-file.sql.gz>
set -euo pipefail
FILE="${1:?Usage: ./restore.sh <backup-file.sql.gz>}"
: "${DATABASE_URL:?Set DATABASE_URL}"
gunzip -c "$FILE" | psql "$DATABASE_URL"
echo "Restored from $FILE"
