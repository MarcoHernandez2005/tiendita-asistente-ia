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

- **Vender:** buscar por nombre o escanear código de barras (el lector escribe el código + Enter), carrito y cobro.
- **Ventas:** historial local con estado Enviada / Pendiente.
- **Resumen:** `GET /api/resumen/{tienda_id}`. Sin conexión muestra la última copia guardada.

## Configuración

`js/config.js`: `TIENDA_ID`, `API_BASE` y el catálogo de respaldo `PRODUCTOS_DEMO`.
Los `producto_id` del catálogo deben coincidir con los `id` de la tabla `productos` en Supabase.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `styles.css` | Interfaz |
| `js/app.js` | Lógica de pantallas, carrito y sincronización automática |
| `js/db.js` | IndexedDB: guardar ventas, pendientes, caché del resumen |
| `js/api.js` | Llamadas a `/api/ventas/sync` y `/api/resumen/{id}` |
| `js/config.js` | Tienda, URL del backend, catálogo de respaldo |
| `sw.js` | Service worker: deja la app disponible sin internet |
| `manifest.webmanifest`, `icons/` | Para instalarla en el celular |
| `serve.py` | Servidor de desarrollo + proxy a la API |
