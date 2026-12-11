**Bot WhatsApp (chat):** [+5215573676213](https://wa.me/5215573676213)

## Problema y Viabilidad

Las tienditas manejan ventas rápidas, fiados, pagos a proveedores y zonas con señal inestable. Depender de internet constante o capturar cierres manuales uno por uno retrasa la operación diaria.

### Comparativa frente a Treinta, Kyte y Lupita

| Criterio | Treinta / Kyte | Lupita / Chatbots Tradicionales | Asistente IA para Tienditas (`tiendita-asistente-ia`) |
| :--- | :--- | :--- | :--- |
| **Modo sin conexión** | Limitado o dependiente de red/sesión | Sin operación offline | **PWA Offline-First** con Service Worker e IndexedDB y sincronización deduplicada (`client_tx_id`) |
| **Cierre diario** | Captura manual campo por campo | Flujos guiados o respuestas genéricas | **WhatsApp multimodal** (foto de hoja de corte + nota de voz) hacia JSON estructurado con confirmación ante baja confianza |
| **Fiados y stock** | Registro separado sin alerta de compra | Sin cálculo de reposición | **Corte diario integrado** con cartera de fiados (`PATCH /api/fiados/{id}/pagar`) y alertas de stock bajo (`stock_actual <= stock_minimo`) |
| **Costo operativo** | Planes o comisiones por funciones | Costo por interacción continua | **Corte por lote al cierre** para concentrar llamadas de IA/API y cuidar los márgenes de la tienda |

### Viabilidad con Tarifas de Meta (Octubre 2026)
Enviar mensajes proactivos o de plantilla por cada evento encarece el uso de WhatsApp Cloud API. Al consolidar el cierre en **cortes por lote** y enviar **una sola respuesta consolidada** (resumen guardado, alerta de stock bajo con sugerencia de pedido y enlace a la PWA), se reduce el volumen de mensajes salientes y el modelo resulta viable para comercios de margen ajustado.

---

## Diagrama de Arquitectura

```text
[Mostrador (Modo Offline / Online)]               [Cierre de Jornada (WhatsApp)]
                 |                                             |
                 v                                             v
+------------------------------------+          +------------------------------------+
| PWA Offline-First (Vercel/Netlify) |          | WhatsApp Cloud API (Webhook)       |
| Service Worker + IndexedDB         |          | Recibe Foto (OCR) o Nota de Voz    |
| client_tx_id + PIN (4 dígitos)     |          +------------------------------------+
+------------------------------------+                         |
                 |                                             v
                 | POST /api/ventas/sync                +------------------------------------+
                 | GET  /api/productos/1                | Pipeline IA Multimodal             |
                 | GET  /api/resumen/1                  | Devuelve JSON + confianza (<0.85   |
                 | PATCH /api/fiados/{id}/pagar         | pide confirmación Sí/Corregir)     |
                 | POST /api/auth/pin                   +------------------------------------+
                 v                                             |
+--------------------------------------------------------------+
| Backend API HTTPS (Render)                                   |
| /api/productos/1, /api/ventas/sync, /api/cortes/lote,        |
| /api/resumen/1, /api/fiados/{id}/pagar, /api/auth/pin        |
+--------------------------------------------------------------+
                 |
                 v
+--------------------------------------------------------------+
| PostgreSQL (Supabase)                                        |
| tiendas, productos, ventas, venta_items, fiados,             |
| cortes_diarios                                               |
+--------------------------------------------------------------+





* **Backend API (Render):** `https://tiendita-backend-api.onrender.com`
* **PWA Offline-First (Vercel/Netlify):** `[]`


## Entorno de desarrollo con Nix (`shell.nix`)

Con Nix no hace falta instalar Python ni Node a mano:

```bash
cd tiendita-asistente-ia
cp .env.example .env      # pon tu DATABASE_URL real
nix-shell                 # o: nix develop
```

El shell deja listos Python 3.11, Node 22, `curl`, `jq`, `psql` y `ngrok`, crea o
actualiza `.venv` con `backend/requirements.txt` y las dependencias del bot
(`google-genai`, `requests`), y carga `.env`.

Comandos disponibles dentro del shell:

| Comando | Qué hace |
|---|---|
| `backend` | FastAPI en `http://localhost:8000` (Swagger en `/docs`) |
| `pwa` | PWA en `http://localhost:5173` con proxy `/api` al backend local |
| `pwa-build` | build estático en `pwa-frontend/dist` (respeta `VITE_API_URL`) |
| `bot` | webhook de WhatsApp + Gemini en el puerto `3000` |
| `tunnel` | `ngrok http 3000` para el webhook de Meta |
| `seed` | puebla la BD (tienda 1 + 100 productos) |
| `health` | consulta `/health` |
| `setup` | reinstala las dependencias de `.venv` |
| `sync-catalogo` | copia el catálogo de `docs/` a la PWA |

Con flakes: `git add shell.nix flake.nix flake.lock` (Nix solo ve archivos
versionados) y después `nix develop`. El paquete `ngrok` es *unfree*, por eso el
`shell.nix` habilita `allowUnfree` únicamente para este entorno.

---

Repo en construcción:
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
