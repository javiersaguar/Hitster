#!/usr/bin/env bash
# Restaura una copia creada con tools/backup.sh. Sustituye la base y los clips.
set -euo pipefail

if [[ $# -lt 1 ]]; then
  printf 'Uso: tools/restore.sh <carpeta-de-copia>\n' >&2
  exit 1
fi

root="$(cd "$(dirname "$0")/.." && pwd)"
src="$1"
audio="${HITSTER_AUDIO_DIR:-$root/.runtime/audio}"

if [[ ! -f "$src/hitster.sql" ]]; then
  printf 'No está %s/hitster.sql\n' "$src" >&2
  exit 1
fi

docker compose -f "$root/compose.yaml" exec -T db psql -U hitster -d hitster < "$src/hitster.sql"

if [[ -d "$src/audio" ]]; then
  mkdir -p "$audio"
  cp -a "$src/audio"/. "$audio/"
fi

printf 'Restaurada la copia de %s\n' "$src"
