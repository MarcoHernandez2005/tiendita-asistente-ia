#!/usr/bin/env bash
# Copia el catálogo maestro (docs/) a la PWA (pwa-frontend/data/).
# Edita SOLO docs/catalogo_productos.json y luego corre este script.
#   ./scripts/sync_catalogo.sh          -> copia
#   ./scripts/sync_catalogo.sh --check  -> solo verifica que estén iguales (sale con 1 si no)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ORIGEN="$ROOT/docs/catalogo_productos.json"
DESTINO="$ROOT/pwa-frontend/data/catalogo_productos.json"

if [[ "${1:-}" == "--check" ]]; then
  if cmp -s "$ORIGEN" "$DESTINO"; then
    echo "OK: el catálogo de la PWA está sincronizado con docs/."
  else
    echo "ERROR: pwa-frontend/data/catalogo_productos.json difiere de docs/. Corre ./scripts/sync_catalogo.sh" >&2
    exit 1
  fi
  exit 0
fi

mkdir -p "$(dirname "$DESTINO")"
cp "$ORIGEN" "$DESTINO"
echo "Catálogo copiado: docs/ -> pwa-frontend/data/"
