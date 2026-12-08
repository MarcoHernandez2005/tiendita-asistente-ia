// Llamadas al backend según API_CONTRACT.md.
import { CONFIG } from './config.js';
import { ventasPendientes, marcarSincronizadas, cacheGet, cacheSet } from './db.js';

const TIMEOUT_MS = 10_000;

async function pedir(path, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(CONFIG.API_BASE + path, {
      ...opts,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...opts.headers },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${path}`);
    const texto = await res.text();
    return texto ? JSON.parse(texto) : null;
  } finally {
    clearTimeout(timer);
  }
}

let sincronizando = null;

/**
 * POST /api/ventas/sync con todas las ventas pendientes, agrupadas por tienda.
 * Con cualquier 2xx se marcan como sincronizadas: el backend deduplica por client_tx_id,
 * así que reenviar una venta que ya llegó no la duplica.
 * Devuelve cuántas ventas se sincronizaron.
 */
export function sincronizarVentas() {
  // Si ya hay una sincronización en curso, se reutiliza en vez de mandar el lote dos veces.
  sincronizando ??= (async () => {
    const pendientes = await ventasPendientes();
    const porTienda = new Map();
    for (const v of pendientes) porTienda.set(v.tienda_id, [...(porTienda.get(v.tienda_id) ?? []), v]);
    let enviadas = 0;
    for (const [tienda_id, ventas] of porTienda) {
      const body = {
        tienda_id,
        ventas: ventas.map(({ client_tx_id, total, metodo_pago, fecha, items }) => ({
          client_tx_id,
          total,
          metodo_pago,
          fecha,
          items,
        })),
      };
      await pedir('/api/ventas/sync', { method: 'POST', body: JSON.stringify(body) });
      await marcarSincronizadas(ventas.map((v) => v.client_tx_id));
      enviadas += ventas.length;
    }
    return enviadas;
  })().finally(() => {
    sincronizando = null;
  });
  return sincronizando;
}

/** GET /api/resumen/{tienda_id}. Sin conexión devuelve la última copia guardada. */
export async function obtenerResumen(tiendaId = CONFIG.TIENDA_ID) {
  const key = `resumen:${tiendaId}`;
  try {
    const datos = await pedir(`/api/resumen/${tiendaId}`);
    const registro = { datos, actualizado: new Date().toISOString() };
    await cacheSet(key, registro);
    return { ...registro, desdeCache: false };
  } catch (err) {
    const guardado = await cacheGet(key);
    if (guardado) return { ...guardado, desdeCache: true };
    throw err;
  }
}
