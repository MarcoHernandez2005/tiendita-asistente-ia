# PWA offline (punto de venta)

App web instalable para registrar ventas **sin internet**. Las ventas se guardan en
IndexedDB y se mandan a `POST /api/ventas/sync` cuando vuelve la conexión.

No tiene dependencias: es HTML + JS (módulos ES) + un service worker. El único "build" es
`node build.mjs`, que copia la app a `dist/` y escribe ahí la URL del backend (`VITE_API_URL`).

## Correrla

```bash
cd pwa-frontend
python serve.py                              # http://localhost:5173
python serve.py --api http://localhost:8000  # si el backend está en otro lado
```

`serve.py` sirve la PWA y reenvía `/api/*` al backend (FastAPI). Así todo queda en el mismo
origen y no hace falta configurar CORS. Ábrela en `localhost` porque el service worker y
`crypto.randomUUID` solo funcionan en `localhost` o con `https`.

Para probar sin red: DevTools → Network → *Offline*, haz ventas, luego quita *Offline*.
Se envían solas (al recuperar la red, al abrir la app y cada 30 s) o con el botón **Enviar**.

## Cómo se guarda cada venta (IndexedDB `tiendita`, store `ventas`)

```json
{
  "client_tx_id": "5d6f14d6-cf0e-42c7-bdef-e4e6caa9b9c7",
  "tienda_id": 1,
  "total": 45.3,
  "metodo_pago": "efectivo",
  "fecha": "2026-12-08T04:08:09Z",
  "items": [{ "producto_id": 3, "cantidad": 2 }],
  "cliente_nombre": "Don Pepe",
  "sincronizada": 0
}
```

- `client_tx_id` es un UUID v4 y es la llave del store: la misma venta no puede guardarse dos veces.
  El backend debe usarlo para no duplicar si una venta llega más de una vez.
- `tienda_id` va una sola vez en la raíz del envío; `sincronizada` es solo local y no se envía.
- `fecha` es ISO 8601 en UTC sin milisegundos, como en `API_CONTRACT.md`.
- `metodo_pago`: `efectivo`, `digital` (QR / transferencia / tarjeta) o `fiado`.
- `cliente_nombre` solo va cuando `metodo_pago` es `fiado` (la PWA no deja cobrar un fiado sin nombre).

Lo que se envía es exactamente el formato de `API_CONTRACT.md` §2:

```json
{ "tienda_id": 1, "ventas": [{ "client_tx_id": "…", "total": 45.3, "metodo_pago": "efectivo", "fecha": "…", "items": [{ "producto_id": 3, "cantidad": 2 }] }] }
```

Cualquier respuesta 2xx marca esas ventas como enviadas; si falla, se quedan pendientes y se reintenta.
Se envían con el botón **Enviar (N)**, con `window.addEventListener('online', syncVentas)`, al abrir la app
y cada 30 s. Un doble toque en Enviar reutiliza el mismo envío y el backend ignora `client_tx_id` repetidos.

## Pestañas

- **Vender:** botones rápidos con lo más vendido en el dispositivo; el buscador filtra todo el catálogo
  por nombre o código de barras (el lector escribe el código + Enter), carrito y cobro.
- **Ventas:** historial local con estado Enviada / Pendiente.
- **Resumen:** pide un PIN de 4 dígitos (`POST /api/auth/pin`) y luego consulta `GET /api/resumen/{tienda_id}`
  (botón **Actualizar**). Cada fiado pendiente tiene **Cobrar / Pagado** → `PATCH /api/fiados/{id}/pagar`.
  Sin conexión muestra la última copia guardada (sin botones de cobro). El PIN se vuelve a pedir al salir de
  la pestaña, al minimizar la app o tras 2 minutos sin actividad.

## Catálogo

`data/catalogo_productos.json` es una copia de `/docs/catalogo_productos.json` (Vercel solo publica
esta carpeta). **Edita solo el de `/docs`** y después, desde la raíz del repo:

```bash
./scripts/sync_catalogo.sh          # copia docs/ -> pwa-frontend/data/
./scripts/sync_catalogo.sh --check  # verifica que estén iguales
```

Cada producto debe traer su `id`: la PWA lo manda como `producto_id` y `backend/seed.py` inserta
los productos con ese mismo `id`, así que nunca reordenes ni reutilices ids.

El catálogo real sale de `GET ${VITE_API_URL}/api/productos/{tienda_id}` y se guarda en IndexedDB
(store `productos`). Sin conexión siempre se lee de IndexedDB; con red se refresca desde el backend.
Si el backend no responde la primera vez, se usa `data/catalogo_productos.json` como respaldo.

`producto_id` sale del campo `id` del JSON. Si el JSON no trae `id`, se usa la posición en el archivo
(el primero es 1), así que el backend debe insertar los productos en ese mismo orden.

## Render Free (servidor dormido)

Tras 15 min sin uso el backend tarda ~50 s en despertar. La PWA hace `GET /health` al abrirse para
irlo despertando, espera hasta 70 s por respuesta (el Resumen avisa "Despertando el servidor…")
y el PIN solo espera 8 s antes de validarse localmente. Las ventas nunca se pierden: quedan pendientes.

## PIN

Lo valida el backend: `POST /api/auth/pin` con `{ "tienda_id": 1, "pin": "1234" }`.
2xx = correcto; 401/403 o `{ "valido": false }` = incorrecto. Si no hay red (o el endpoint aún no existe),
se compara contra el último PIN que el backend aceptó en ese celular (guardado como hash SHA-256) o,
si nunca hubo uno, contra `1234` (`localStorage.setItem('PIN', '4321')` lo cambia).

## Configuración

`js/config.js`: `TIENDA_ID`, `API_BASE`, métodos de pago, `CATALOGO_URL`, número de botones rápidos y PIN de respaldo.
`API_BASE` toma el valor de `js/env.js` (vacío en local; en producción lo escribe `build.mjs` con `VITE_API_URL`).
Para probar contra otro backend sin redeploy: `localStorage.setItem('API_BASE', 'https://…')`.

## Despliegue (Vercel)

1. *Add New Project* → importar el repo → **Root Directory: `pwa-frontend`**, Framework: *Other*.
   Build command y output (`node build.mjs` → `dist`) ya vienen en `vercel.json`.
2. *Settings → Environment Variables*: `VITE_API_URL = https://tiendita-api.onrender.com` (el link HTTPS
   del backend, sin `/` al final) en Production y Preview. Si cambia, hay que hacer *Redeploy*.
3. El backend debe aceptar el dominio `https://….vercel.app` en CORS (y `http://localhost:5173`).
4. Abrir el enlace `https://…vercel.app` en Chrome de Android → menú → *Instalar app*.

En Netlify es igual: Base directory `pwa-frontend`, la variable `VITE_API_URL`, y `netlify.toml` pone el build.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `styles.css` | Interfaz |
| `js/app.js` | Lógica de pantallas, carrito y sincronización automática |
| `js/db.js` | IndexedDB: ventas, pendientes, catálogo y caché del resumen |
| `js/api.js` | Llamadas a productos, ventas/sync, resumen, fiados/pagar y auth/pin |
| `js/catalogo.js` | Descarga el catálogo (backend o JSON de respaldo) y lo guarda en IndexedDB |
| `js/config.js` | Tienda, URL del backend, métodos de pago, catálogo, PIN |
| `js/env.js` | URL del backend (`build.mjs` lo genera con `VITE_API_URL`) |
| `build.mjs` | Copia la app a `dist/` con la URL del backend |
| `data/catalogo_productos.json` | Copia del catálogo de `/docs` |
| `vercel.json`, `netlify.toml` | Build y headers para el despliegue |
| `sw.js` | Service worker: deja la app disponible sin internet |
| `manifest.webmanifest`, `icons/` | Para instalarla en el celular |
| `serve.py` | Servidor de desarrollo + proxy a la API |
