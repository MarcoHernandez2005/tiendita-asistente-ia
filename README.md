# Tiendita Asistente IA

Punto de venta **offline** y **corte diario por WhatsApp con IA** para tiendas de barrio.

| | |
|---|---|
| Bot de WhatsApp (tienda de prueba) | [+52 1 55 7367 6213](https://wa.me/5215573676213) |
| Backend (Render) | https://tiendita-backend-api.onrender.com · Swagger en [`/docs`](https://tiendita-backend-api.onrender.com/docs) |
| PWA (Render) | https://tiendita-pwa.onrender.com/ |
| Video demostrativo | [Google Drive](https://drive.google.com/drive/folders/1a1mgpwwU01Xb15CqAYouNMA_aDU22AI7?usp=sharing) |

> El backend usa el plan gratuito de Render: se duerme tras 15 min sin uso y tarda ~50 s en despertar. Abre `/health` antes de probar.

## Objetivo

Que el tendero registre sus ventas **aunque no tenga internet** y cierre su día mandando por WhatsApp **una foto de su hoja de corte o una nota de voz**. El sistema extrae ventas, gastos y fiados con IA, los guarda y le devuelve su ganancia estimada, los productos por agotarse y quién le debe.

## Funcionalidades

- **PWA offline (Vender / Ventas / Resumen):** catálogo de 100 productos, búsqueda por nombre, proveedor o código de barras (lector + Enter), botones rápidos con lo más vendido, cobro en efectivo, digital o fiado.
- **Sincronización sin duplicados:** las ventas se guardan en IndexedDB con un `client_tx_id` (UUID) y se envían al volver la red, al abrir la app, cada 30 s o con **Enviar (N)**.
- **Inventario:** descuento de stock al sincronizar y alertas de stock bajo con cantidad sugerida.
- **Fiados:** agrupados por cliente sin importar mayúsculas o espacios, y liquidación con **Cobrar / Pagado**.
- **Resumen protegido con PIN:** ventas del día, efectivo, pagos digitales, stock bajo y fiados. Se bloquea al cambiar de pestaña, minimizar o tras 2 min sin uso.
- **Bot de WhatsApp + Gemini:** foto o nota de voz → JSON (`ventas_totales`, `gastos`, `fiados`, `confianza`). Si la confianza es menor a 0.85, pide revisar; si el tema no es de la tienda, lo rechaza.

## Arquitectura

```
[PWA (pwa-frontend/) · Render] ──HTTPS──▶ [Backend FastAPI (backend/) · Render] ──TLS──▶ [PostgreSQL · Supabase]
                                                       ▲
[WhatsApp] ─▶ Meta Cloud API ─▶ [Bot ai-engine/servidor.py + Gemini] ── POST /api/cortes/lote
```

| Carpeta | Contenido |
|---|---|
| `backend/` | `main.py` (API), `seed.py` (tienda 1 + 100 productos), `requirements.txt` |
| `pwa-frontend/` | PWA sin dependencias (HTML + módulos ES + service worker), `build.mjs`, `serve.py`, `vercel.json` (opcional) |
| `ai-engine/` | `servidor.py` (webhook WhatsApp + Gemini), `prompts.md` |
| `docs/` | catálogo, hoja de corte imprimible, checklist de QA, guion del video |
| `db/schema.sql` | estructura de la base de datos |
| `API_CONTRACT.md` | contrato JSON entre componentes |

## Tecnologías

Python 3.11 · FastAPI · Uvicorn · Pydantic · psycopg2 · PostgreSQL (Supabase) · HTML/CSS/JavaScript (IndexedDB, Service Worker, Web Crypto) · Node 18+ (solo para el build) · WhatsApp Cloud API (Meta) · Gemini API (`google-genai`) · Render · ngrok · Nix (opcional).

## Requisitos previos

- Git, Python 3.11+, Node 18+ y Chrome.
- Una base PostgreSQL (por ejemplo, un proyecto gratuito de Supabase).
- Solo para el bot: cuenta de Meta for Developers con WhatsApp Cloud API, clave de Gemini y ngrok (o un hosting con HTTPS).
- Opcional: Nix (`nix-shell` deja todo listo; ver más abajo).

## Instalación y configuración

```bash
git clone https://github.com/MarcoHernandez2005/tiendita-asistente-ia.git
cd tiendita-asistente-ia
cp .env.example .env          # editar con valores propios; .env NO se sube
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
```

### Variables de entorno (`.env.example`)

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Cadena de conexión de PostgreSQL (Supabase → *Project Settings → Database*). |
| `WHATSAPP_TOKEN` | Token de acceso de WhatsApp Cloud API (bot). |
| `WHATSAPP_PHONE_ID` | ID del número de WhatsApp en Meta (bot). |
| `TELEFONO_TIENDA` | Número de WhatsApp de la tienda tal como está en `tiendas.whatsapp_numero` (bot). |
| `AI_API_KEY` | Clave de la API de Gemini (bot). |
| `BACKEND_CORTES_URL` | Opcional. URL de `/api/cortes/lote`; por defecto, la de Render. |
| `JWT_OR_PIN_SECRET` | Reservada para autenticación futura. |

Nunca subas credenciales reales: el bot y el backend las leen solo del `.env`. Si falta una variable del bot, `servidor.py` no arranca y dice cuál.

### Base de datos

```bash
psql "$DATABASE_URL" -f db/schema.sql   # crea las 6 tablas
python backend/seed.py                  # tienda 1 "Tiendita La Esquina" (PIN 1234) + 100 productos
```

En Supabase también puedes pegar `db/schema.sql` en el *SQL Editor*.

## Ejecución

```bash
# Backend → http://localhost:8000/docs
cd backend && uvicorn main:app --reload --port 8000

# PWA (otra terminal) → http://localhost:5173 (proxy /api al backend)
cd pwa-frontend && python3 serve.py --api http://localhost:8000

# Build de producción (lo mismo que hace el despliegue)
cd pwa-frontend && VITE_API_URL=https://tiendita-backend-api.onrender.com node build.mjs

# Bot de WhatsApp (puerto 3000) + túnel
pip install google-genai requests
python ai-engine/servidor.py
ngrok http 3000   # Meta → WhatsApp → Configuración → Webhook: https://<ngrok>/webhook, campo "messages"
```

Con Nix: `nix-shell` y luego los comandos `backend`, `pwa`, `pwa-build`, `bot`, `tunnel`, `seed`, `health`.

### Despliegue

- **Backend (Render):** Web Service con raíz `backend/`, comando `uvicorn main:app --host 0.0.0.0 --port $PORT` y variable `DATABASE_URL`.
- **PWA (Render, Static Site):** raíz `pwa-frontend`, *Build Command* `node build.mjs`, *Publish Directory* `dist` y variable `VITE_API_URL` (sin `/` final).

## Endpoints

| Método | Ruta | Uso |
|---|---|---|
| GET | `/health` | Estado / despertar |
| GET | `/api/productos/{tienda_id}` | Catálogo |
| POST | `/api/ventas/sync` | Ventas de la PWA (ignora `client_tx_id` repetidos) |
| POST | `/api/cortes/lote` | Corte diario del bot |
| GET | `/api/resumen/{tienda_id}` | Tablero del día |
| PATCH | `/api/fiados/{id}/pagar` | Liquida los fiados del cliente |
| POST | `/api/auth/pin` | Valida el PIN (401 si es incorrecto) |

Ejemplos de cuerpo y respuesta en [`API_CONTRACT.md`](API_CONTRACT.md).

## Pruebas rápidas

1. `GET /health` → `{"status":"ok"}`.
2. PWA en modo avión → 2 ventas → aparecen *Pendiente* → quitar modo avión → *Enviada*.
3. Resumen con PIN `0000` (rechaza) y `1234` (muestra datos).
4. Mandar `hola` y luego una foto de `docs/hoja_de_corte.html` al bot.

Resultados completos en [`docs/QA_CHECKLIST.md`](docs/QA_CHECKLIST.md).

## Evidencias

Video demostrativo (PWA en modo avión, sincronización, corte por WhatsApp y resumen con PIN): [Google Drive](https://drive.google.com/drive/folders/1a1mgpwwU01Xb15CqAYouNMA_aDU22AI7?usp=sharing).

Pruebas registradas en [`docs/QA_CHECKLIST.md`](docs/QA_CHECKLIST.md); todas se aprobaron en la prueba integral del 10 de diciembre de 2026.

## Equipo

| Integrante | Responsabilidades |
|---|---|
| Marco Antonio Hernández Torres | Backend FastAPI, base de datos (Supabase), despliegue en Render |
| Libni Jael Morales Silva | Bot de WhatsApp, prompts e integración con Gemini |
| Darshan Israel Perez Servin | PWA offline, sincronización, despliegue de la PWA en Render, entorno Nix |
| Edgar Felipe Campos Mendoza | QA, catálogo, hoja de corte, README y video |

Proyecto final de **Administración de Empresas de Software**.

---

```
  ,-.       _,---._ __  / \
 /  )    .-'       `./ /   \
(  (   ,'            `/    /|
 \  `-"             \'\   / |
  `.              ,  \ \ /  |
   /`.          ,'-`----Y   |
  (            ;        |   '
  |  ,-.    ,-'         |  /
  |  | (   |            | /
  )  |  \  `.___________|/
  `--'   `--'
```
