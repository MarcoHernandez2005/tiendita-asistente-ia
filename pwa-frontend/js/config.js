// Configuración de la PWA. Aquí no va nada secreto: ni API keys ni DATABASE_URL.

function leer(key, def) {
  try {
    return localStorage.getItem(key) ?? def;
  } catch {
    return def;
  }
}

export const CONFIG = {
  // Vacío = mismo origen. serve.py reenvía /api/* al backend, así no hace falta CORS.
  // Si sirves la PWA desde otro lado: localStorage.setItem('API_BASE', 'http://host:8000')
  API_BASE: leer('API_BASE', ''),
  TIENDA_ID: Number(leer('TIENDA_ID', 1)),
  // Cada cuánto reintentar la sincronización si quedan ventas pendientes (ms).
  SYNC_INTERVAL_MS: 30_000,
};

export const METODOS_PAGO = ['efectivo', 'tarjeta', 'transferencia'];

// Catálogo de productos (copia de /docs/catalogo_productos.json, ver README).
export const CATALOGO_URL = './data/catalogo_productos.json';

// Cuántos botones rápidos se muestran cuando el buscador está vacío.
export const BOTONES_RAPIDOS = 12;

// PIN para ver el Resumen. Se cambia con localStorage.setItem('PIN', '4321').
export const PIN = leer('PIN', '1234');
