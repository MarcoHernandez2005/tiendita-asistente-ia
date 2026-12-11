// Llamadas al backend según API_CONTRACT.md y la guía del 9 de diciembre.
import { CONFIG, PIN } from './config.js';
import { ventasPendientes, marcarSincronizadas, cacheGet, cacheSet } from './db.js';

// Render Free tarda ~50 s en despertar tras 15 min sin uso: se espera hasta 70 s.
const TIMEOUT_MS = 70_000;

export class HttpError extends Error {
  constructor(status, path) {
    super(`HTTP ${status} en ${path}`);
    this.status = status;
  }
}

export async function pedir(path, { timeout = TIMEOUT_MS, ...opts } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(CONFIG.API_BASE + path, {
      ...opts,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...opts.headers },
    });
    if (!res.ok) throw new HttpError(res.status, path);
    const texto = await res.text();
    return texto ? JSON.parse(texto) : null;
  } finally {
    clearTimeout(timer);
  }
}

let sincronizando = null;

/**
 * POST /api/ventas/sync con todas las ventas pendientes, agrupadas por tienda.
 * Con cualquier 2xx se marcan como sincronizadas: el backend deduplica por client_tx_id
 * (ON CONFLICT DO NOTHING), así que reenviar una venta que ya llegó no la duplica.
 * Devuelve cuántas ventas se sincronizaron.
 */
export function sincronizarVentas() {
  // Si ya hay una sincronización en curso (doble toque en "Enviar"), se reutiliza.
  sincronizando ??= (async () => {
    const pendientes = await ventasPendientes();
    const porTienda = new Map();
    for (const v of pendientes) porTienda.set(v.tienda_id, [...(porTienda.get(v.tienda_id) ?? []), v]);
    let enviadas = 0;
    for (const [tienda_id, ventas] of porTienda) {
      const body = {
        tienda_id,
        ventas: ventas.map(({ client_tx_id, total, metodo_pago, fecha, items, cliente_nombre }) => ({
          client_tx_id,
          total,
          metodo_pago,
          fecha,
          items,
          ...(cliente_nombre ? { cliente_nombre } : {}),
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

/** GET /health al abrir la app, para que Render vaya despertando mientras el tendero vende. */
export const despertarBackend = () => pedir('/health').catch(() => {});

/** GET /api/productos/{tienda_id}. Acepta un arreglo o { productos: [...] }. */
export async function obtenerProductos(tiendaId = CONFIG.TIENDA_ID) {
  const datos = await pedir(`/api/productos/${tiendaId}`);
  const lista = Array.isArray(datos) ? datos : datos?.productos;
  if (!Array.isArray(lista)) throw new Error('Respuesta inesperada de /api/productos');
  return lista;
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

/** PATCH /api/fiados/{id}/pagar: marca el fiado como liquidado (pagado = TRUE). */
export const pagarFiado = (id) => pedir(`/api/fiados/${encodeURIComponent(id)}/pagar`, { method: 'PATCH' });

// ---------- PIN ----------
const PIN_HASH_KEY = 'PIN_HASH';

async function sha256(texto) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function leerLocal(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Sin red (o si el backend aún no tiene /api/auth/pin): se compara contra el último PIN
// que el backend aceptó en este dispositivo (guardado como hash) o, si nunca hubo uno, el de config.js.
async function validarPinLocal(pin, tiendaId) {
  const hash = leerLocal(`${PIN_HASH_KEY}:${tiendaId}`);
  return hash ? hash === (await sha256(`${tiendaId}:${pin}`)) : pin === PIN;
}

/**
 * POST /api/auth/pin { tienda_id, pin }. Devuelve true si el backend acepta el PIN.
 * 401/403 o { valido: false } = PIN incorrecto.
 */
export async function validarPin(pin, tiendaId = CONFIG.TIENDA_ID) {
  try {
    const r = await pedir('/api/auth/pin', {
      method: 'POST',
      body: JSON.stringify({ tienda_id: tiendaId, pin }),
      timeout: 8_000, // si Render está dormido no se hace esperar al tendero: se valida local
    });
    const valido = !(r && (r.valido === false || r.valid === false || r.ok === false));
    if (valido) {
      try {
        localStorage.setItem(`${PIN_HASH_KEY}:${tiendaId}`, await sha256(`${tiendaId}:${pin}`));
      } catch {
        /* sin localStorage: la próxima vez sin red se usa el PIN de config.js */
      }
    }
    return valido;
  } catch (err) {
    if (err instanceof HttpError && (err.status === 401 || err.status === 403)) return false;
    console.warn('PIN validado localmente:', err.message);
    return validarPinLocal(pin, tiendaId);
  }
}
