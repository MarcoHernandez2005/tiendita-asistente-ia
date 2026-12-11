// IndexedDB: ventas offline, catálogo de productos y caché del resumen.
// Cada venta se guarda con los campos de API_CONTRACT.md §2 (client_tx_id, total,
// metodo_pago, fecha, items[{producto_id, cantidad}], cliente_nombre si es fiado) más dos campos locales:
// tienda_id (va en la raíz del envío) y sincronizada (no se envía).

const DB_NAME = 'tiendita';
const DB_VERSION = 2;
const VENTAS = 'ventas';
const CACHE = 'cache';
const PRODUCTOS = 'productos';

let dbPromise;

function openDB() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      // Por versión, para no borrar las ventas de quien ya tenía la app instalada.
      if (e.oldVersion < 1) {
        // client_tx_id es la llave primaria: una venta no puede quedar guardada dos veces.
        const ventas = db.createObjectStore(VENTAS, { keyPath: 'client_tx_id' });
        ventas.createIndex('sincronizada', 'sincronizada');
        db.createObjectStore(CACHE);
      }
      if (e.oldVersion < 2) {
        const productos = db.createObjectStore(PRODUCTOS, { keyPath: 'producto_id' });
        productos.createIndex('codigo_barras', 'codigo_barras');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

// Ejecuta fn(store) en una transacción y resuelve con el resultado de la request que devuelva.
async function run(storeName, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const req = fn(t.objectStore(storeName));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/** UUID v4. crypto.randomUUID solo existe en contexto seguro (https o localhost). */
export function nuevoClientTxId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** ISO 8601 en UTC sin milisegundos, igual que el contrato: 2026-12-08T14:30:00Z */
export function fechaISO(d = new Date()) {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Guarda una venta nueva como pendiente de sincronizar.
 * items: [{ producto_id, cantidad, precio_venta }]; precio_venta solo sirve para calcular el total.
 * cliente_nombre solo aplica cuando metodo_pago es 'fiado'.
 */
export async function guardarVenta({ tienda_id, metodo_pago, items, cliente_nombre }) {
  const centavos = items.reduce((s, i) => s + Math.round(i.precio_venta * 100) * i.cantidad, 0);
  const venta = {
    client_tx_id: nuevoClientTxId(),
    tienda_id,
    total: centavos / 100,
    metodo_pago,
    fecha: fechaISO(),
    items: items.map(({ producto_id, cantidad }) => ({ producto_id, cantidad })),
    ...(metodo_pago === 'fiado' && cliente_nombre ? { cliente_nombre } : {}),
    sincronizada: 0, // 0/1: IndexedDB no indexa booleanos
  };
  await run(VENTAS, 'readwrite', (s) => s.add(venta));
  return venta;
}

export const ventasPendientes = () => run(VENTAS, 'readonly', (s) => s.index('sincronizada').getAll(0));

export const todasLasVentas = () => run(VENTAS, 'readonly', (s) => s.getAll());

export async function marcarSincronizadas(ids) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(VENTAS, 'readwrite');
    const s = t.objectStore(VENTAS);
    for (const id of ids) {
      s.get(id).onsuccess = (e) => {
        const v = e.target.result;
        if (v) s.put({ ...v, sincronizada: 1 });
      };
    }
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

export const cacheSet = (key, value) => run(CACHE, 'readwrite', (s) => s.put(value, key));
export const cacheGet = (key) => run(CACHE, 'readonly', (s) => s.get(key));

export const leerProductos = () => run(PRODUCTOS, 'readonly', (s) => s.getAll());

/** Reemplaza el catálogo completo en una sola transacción. */
export async function guardarProductos(lista) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(PRODUCTOS, 'readwrite');
    const s = t.objectStore(PRODUCTOS);
    s.clear();
    for (const p of lista) s.put(p);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
