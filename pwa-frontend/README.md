# PWA offline (punto de venta)

App web instalable para registrar ventas **sin internet**. Las ventas se guardan en
IndexedDB y se mandan a `POST /api/ventas/sync` cuando vuelve la conexión.

No tiene dependencias ni paso de build: es HTML + JS (módulos ES) + un service worker.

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
  "sincronizada": 0
}
```

- `client_tx_id` es un UUID v4 y es la llave del store: la misma venta no puede guardarse dos veces.
  El backend debe usarlo para no duplicar si una venta llega más de una vez.
- `tienda_id` va una sola vez en la raíz del envío; `sincronizada` es solo local y no se envía.
- `fecha` es ISO 8601 en UTC sin milisegundos, como en `API_CONTRACT.md`.
- `metodo_pago`: `efectivo`, `tarjeta` o `transferencia`.

Lo que se envía es exactamente el formato de `API_CONTRACT.md` §2:

```json
{ "tienda_id": 1, "ventas": [{ "client_tx_id": "…", "total": 45.3, "metodo_pago": "efectivo", "fecha": "…", "items": [{ "producto_id": 3, "cantidad": 2 }] }] }
```

Cualquier respuesta 2xx marca esas ventas como enviadas; si falla, se quedan pendientes y se reintenta.

## Pestañas

- **Vender:** botones rápidos con lo más vendido en el dispositivo; el buscador filtra todo el catálogo
  por nombre o código de barras (el lector escribe el código + Enter), carrito y cobro.
- **Ventas:** historial local con estado Enviada / Pendiente.
- **Resumen:** pide un PIN de 4 dígitos y luego consulta `GET /api/resumen/{tienda_id}`.
  Sin conexión muestra la última copia guardada. El PIN se vuelve a pedir al salir de la pestaña,
  al minimizar la app o tras 2 minutos sin actividad.

## Catálogo

`data/catalogo_productos.json` es una copia de `/docs/catalogo_productos.json` (Vercel solo publica
esta carpeta). **Edita solo el de `/docs`** y después, desde la raíz del repo:

```bash
./scripts/sync_catalogo.sh          # copia docs/ -> pwa-frontend/data/
./scripts/sync_catalogo.sh --check  # verifica que estén iguales
```

Cada producto debe traer su `id`: la PWA lo manda como `producto_id` y `backend/seed.py` inserta
los productos con ese mismo `id`, así que nunca reordenes ni reutilices ids.

La primera vez que se abre la app el catálogo se descarga y se guarda en IndexedDB (store `productos`);
después funciona sin internet y, si hay red, se refresca solo.

`producto_id` sale del campo `id` del JSON. Si el JSON no trae `id`, se usa la posición en el archivo
(el primero es 1), así que el backend debe insertar los productos en ese mismo orden.

## PIN

Por defecto `1234`. Para cambiarlo en un dispositivo: `localStorage.setItem('PIN', '4321')` en la consola.

## Configuración

`js/config.js`: `TIENDA_ID`, `API_BASE`, `CATALOGO_URL`, número de botones rápidos y PIN.

## Despliegue (Vercel)

1. *Add New Project* → importar el repo → **Root Directory: `pwa-frontend`**, Framework: *Other*, sin build.
2. En `vercel.json` cambiar `URL-DEL-BACKEND` por el dominio del backend. Vercel reenvía `/api/*`
   igual que `serve.py`, así la PWA sigue en el mismo origen y no hace falta CORS.
3. Abrir el enlace `https://…vercel.app` en Chrome de Android → menú → *Instalar app*.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `styles.css` | Interfaz |
| `js/app.js` | Lógica de pantallas, carrito y sincronización automática |
| `js/db.js` | IndexedDB: ventas, pendientes, catálogo y caché del resumen |
| `js/api.js` | Llamadas a `/api/ventas/sync` y `/api/resumen/{id}` |
| `js/catalogo.js` | Descarga el catálogo y lo guarda en IndexedDB |
| `js/config.js` | Tienda, URL del backend, catálogo, PIN |
| `data/catalogo_productos.json` | Copia del catálogo de `/docs` |
| `vercel.json` | Reenvío de `/api/*` al backend en producción |
| `sw.js` | Service worker: deja la app disponible sin internet |
| `manifest.webmanifest`, `icons/` | Para instalarla en el celular |
| `serve.py` | Servidor de desarrollo + proxy a la API |
