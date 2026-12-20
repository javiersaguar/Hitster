#!/usr/bin/env bash
# Copia de seguridad de la instalación familiar: PostgreSQL y carpeta de clips.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
stamp="$(date +%Y%m%d-%H%M%S)"
dest="${1:-$root/.runtime/backups/$stamp}"
audio="${HITSTER_AUDIO_DIR:-$root/.runtime/audio}"

mkdir -p "$dest"
docker compose -f "$root/compose.yaml" exec -T db pg_dump -U hitster --clean --if-exists hitster > "$dest/hitster.sql"

if [[ -d "$audio" ]]; then
  mkdir -p "$dest/audio"
  cp -a "$audio"/. "$dest/audio/"
fi

printf 'Copia guardada en %s\n' "$dest"
