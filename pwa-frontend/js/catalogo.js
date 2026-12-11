// Catálogo de productos: se guarda en IndexedDB para que el buscador funcione sin internet.
// Fuente principal: GET ${API}/api/productos/{tienda_id} (datos reales de Supabase).
// Respaldo: data/catalogo_productos.json (copia de /docs), por si el backend no responde
// la primera vez que se abre la app.
import { CATALOGO_URL } from './config.js';
import { leerProductos, guardarProductos } from './db.js';
import { obtenerProductos } from './api.js';

/**
 * Acepta los campos del backend y del JSON de /docs:
 * { id, codigo|codigo_barras, nombre, precio|precio_venta, stock_actual?, stock_minimo?, proveedor }.
 */
function normalizar(lista) {
  return lista
    .map((p, i) => ({
      producto_id: Number(p.id ?? p.producto_id ?? i + 1),
      codigo_barras: String(p.codigo_barras ?? p.codigo ?? ''),
      nombre: String(p.nombre ?? ''),
      precio_venta: Number(p.precio_venta ?? p.precio),
      stock_actual: p.stock_actual == null ? null : Number(p.stock_actual),
      proveedor: p.proveedor ?? '',
    }))
    .filter((p) => p.nombre && Number.isFinite(p.precio_venta))
    .sort((a, b) => a.producto_id - b.producto_id); // mismo orden que devuelve IndexedDB
}

async function desdeJson() {
  const res = await fetch(CATALOGO_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${CATALOGO_URL}`);
  return res.json();
}

/** Descarga el catálogo (backend primero, JSON de respaldo) y lo guarda en IndexedDB. */
async function descargar({ soloBackend = false } = {}) {
  let lista;
  try {
    lista = normalizar(await obtenerProductos());
    if (!lista.length) throw new Error('El backend devolvió el catálogo vacío');
  } catch (err) {
    if (soloBackend) throw err;
    console.warn('Catálogo del backend no disponible, se usa el JSON local:', err.message);
    lista = normalizar(await desdeJson());
  }
  if (!lista.length) throw new Error('Catálogo vacío');
  await guardarProductos(lista);
  return lista;
}

/**
 * Devuelve el catálogo. Sin conexión siempre lee de IndexedDB.
 * La primera vez lo descarga; después usa la copia local y, con red, la refresca desde el
 * backend en segundo plano. onActualizado(lista) se llama si la copia refrescada cambió.
 */
export async function cargarCatalogo(onActualizado) {
  const local = await leerProductos();
  if (!local.length) return descargar();
  if (navigator.onLine) {
    // Ya hay copia local: solo se reemplaza con datos reales del backend, no con el JSON fijo.
    descargar({ soloBackend: true })
      .then((nueva) => {
        if (JSON.stringify(nueva) !== JSON.stringify(local)) onActualizado?.(nueva);
      })
      .catch((e) => console.warn('No se pudo refrescar el catálogo:', e.message));
  }
  return local;
}
