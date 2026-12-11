# Entorno de desarrollo reproducible para "Tiendita Asistente IA".
#
# Uso:
#   nix-shell                 # desde la raíz del repo
#   nix-shell --run "backend" # o `nix develop` si usas flakes
#
# Qué incluye:
#   · Python 3.11 (crea/actualiza .venv con backend/requirements.txt + deps del bot)
#   · Node 22 (build de la PWA, sin dependencias externas)
#   · git, curl, jq, psql, ngrok (ngrok es unfree: ver allowUnfree abajo)
#
# Al entrar al shell se activa .venv y quedan disponibles los comandos:
#   setup, backend, pwa, pwa-build, bot, seed, tunnel, health, sync-catalogo
{ pkgs ? import <nixpkgs> { config.allowUnfree = true; } }:

let
  python = pkgs.python311;
  # Bibliotecas que necesitan los wheels de PyPI en NixOS (psycopg2-binary usa libz).
  runtimeLibs = pkgs.lib.makeLibraryPath [
    pkgs.zlib
    pkgs.openssl
    pkgs.libpq
  ];
in
pkgs.mkShell {
  name = "tiendita-asistente-ia";

  packages = with pkgs; [
    python
    nodejs_22
    git
    curl
    jq
    postgresql # psql / pg_dump para revisar Supabase
    zlib # requerido por el wheel de psycopg2-binary
    openssl
    libpq
    ngrok # túnel del webhook de WhatsApp (paquete unfree)
    which
    coreutils
  ];

  # Dependencias del bot (ai-engine/servidor.py) que no están en backend/requirements.txt.
  BOT_DEPS = "google-genai requests";

  shellHook = ''
    export TIENDITA_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
    export TIENDITA_VENV="$TIENDITA_ROOT/.venv"
    export PYTHONUNBUFFERED=1
    # Wheels manylinux (psycopg2, etc.) buscan libz/openssl/libpq fuera del store.
    export LD_LIBRARY_PATH="${runtimeLibs}''${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

    # Carga .env (DATABASE_URL, tokens, etc.) si existe.
    if [ -f "$TIENDITA_ROOT/.env" ]; then
      set -a
      . "$TIENDITA_ROOT/.env"
      set +a
    fi

    # Huella de las dependencias para reinstallar solo cuando cambian.
    _tiendita_deps_hash() {
      {
        cat "$TIENDITA_ROOT/backend/requirements.txt"
        printf '%s\n' $BOT_DEPS
      } | sha256sum | cut -d' ' -f1
    }

    # Crea o actualiza .venv con las dependencias del backend y del bot.
    setup() {
      local pyver
      pyver="$(python -c 'import sys; print(".".join(map(str, sys.version_info[:3])))')"
      echo "→ Preparando .venv con Python $pyver (la primera vez descarga paquetes)…"
      if [ ! -x "$TIENDITA_VENV/bin/python" ]; then
        python -m venv "$TIENDITA_VENV" || return 1
      fi
      "$TIENDITA_VENV/bin/python" -m pip install --disable-pip-version-check -q \
        --upgrade-strategy only-if-needed \
        -r "$TIENDITA_ROOT/backend/requirements.txt" $BOT_DEPS || return 1
      _tiendita_deps_hash > "$TIENDITA_VENV/.tiendita-deps"
      echo "✅ Dependencias instaladas en .venv"
    }

    # --- Atajos del proyecto ---------------------------------------------------
    backend() { ( cd "$TIENDITA_ROOT/backend" && uvicorn main:app --reload --port 8000 ); }
    pwa() { ( cd "$TIENDITA_ROOT/pwa-frontend" && python serve.py "$@" ); }
    pwa-build() {
      ( cd "$TIENDITA_ROOT/pwa-frontend" \
        && VITE_API_URL="''${VITE_API_URL:-https://tiendita-backend-api.onrender.com}" node build.mjs )
    }
    bot() { ( cd "$TIENDITA_ROOT/ai-engine" && python servidor.py ); }
    seed() { ( cd "$TIENDITA_ROOT" && python backend/seed.py ); }
    tunnel() { ngrok http "''${1:-3000}"; }
    health() { curl -fsS "''${1:-http://localhost:8000}/health" && echo; }
    sync-catalogo() { "$TIENDITA_ROOT/scripts/sync_catalogo.sh" "$@"; }

    # --- Preparación automática ------------------------------------------------
    if [ ! -f "$TIENDITA_ROOT/.env" ] && [ -f "$TIENDITA_ROOT/.env.example" ]; then
      echo "⚠️  No hay .env. Créalo con: cp .env.example .env  (y pon tu DATABASE_URL real)"
    fi

    if [ ! -x "$TIENDITA_VENV/bin/python" ] \
      || [ "$(_tiendita_deps_hash)" != "$(cat "$TIENDITA_VENV/.tiendita-deps" 2>/dev/null)" ]; then
      setup || echo "⚠️  No se pudo preparar .venv. Revisa la red y ejecuta: setup"
    fi

    if [ -x "$TIENDITA_VENV/bin/python" ]; then
      . "$TIENDITA_VENV/bin/activate"
      hash -r 2>/dev/null || true
    fi

    echo ""
    echo "Tiendita Asistente IA — entorno listo"
    echo "  backend        FastAPI en http://localhost:8000  (/docs)"
    echo "  pwa            PWA en http://localhost:5173        (proxy /api al backend local)"
    echo "  pwa-build      build estático en pwa-frontend/dist"
    echo "  bot            webhook de WhatsApp/Gemini en :3000"
    echo "  tunnel [port]  expone el webhook con ngrok (por defecto :3000)"
    echo "  seed           puebla la BD (tienda 1 + 100 productos)"
    echo "  health [url]   verifica /health"
    echo "  setup          reinstala .venv si hace falta"
    echo ""
  '';
}
