#!/usr/bin/env bash
# Usage: ./backup.sh [output-dir]  (defaults to ./backups)
set -euo pipefail
OUT_DIR="${1:-$(dirname "$0")/backups}"
mkdir -p "$OUT_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
FILE="$OUT_DIR/clientsphere_${STAMP}.sql.gz"
: "${DATABASE_URL:?Set DATABASE_URL, e.g. postgres://clientsphere:password@localhost:5432/clientsphere}"
pg_dump "$DATABASE_URL" | gzip > "$FILE"
echo "Backup written to $FILE"
