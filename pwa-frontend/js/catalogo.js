// Catálogo de productos: se guarda en IndexedDB para que el buscador funcione sin internet.
import { CATALOGO_URL } from './config.js';
import { leerProductos, guardarProductos } from './db.js';

/**
 * El JSON trae { id?, codigo_barras, nombre, precio_venta, stock_minimo?, proveedor }.
 * Si no trae id, se usa la posición en el archivo (1, 2, 3…): el backend debe
 * insertar los productos en ese mismo orden para que los producto_id coincidan.
 */
function normalizar(lista) {
  return lista
    .map((p, i) => ({
      producto_id: Number(p.id ?? p.producto_id ?? i + 1),
      codigo_barras: String(p.codigo_barras ?? ''),
      nombre: String(p.nombre),
      precio_venta: Number(p.precio_venta),
      proveedor: p.proveedor ?? '',
    }))
    .filter((p) => p.nombre && Number.isFinite(p.precio_venta))
    .sort((a, b) => a.producto_id - b.producto_id); // mismo orden que devuelve IndexedDB
}

async function descargar() {
  const res = await fetch(CATALOGO_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${CATALOGO_URL}`);
  const lista = normalizar(await res.json());
  if (!lista.length) throw new Error('Catálogo vacío');
  await guardarProductos(lista);
  return lista;
}

/**
 * Devuelve el catálogo. La primera vez lo descarga y lo guarda en IndexedDB;
 * después usa la copia local y, si hay red, la refresca en segundo plano.
 * onActualizado(lista) se llama si la copia refrescada cambió.
 */
export async function cargarCatalogo(onActualizado) {
  const local = await leerProductos();
  if (!local.length) return descargar();
  if (navigator.onLine) {
    descargar()
      .then((nueva) => {
        if (JSON.stringify(nueva) !== JSON.stringify(local)) onActualizado?.(nueva);
      })
      .catch((e) => console.warn('No se pudo refrescar el catálogo:', e));
  }
  return local;
}
