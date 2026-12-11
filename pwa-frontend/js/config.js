// Configuración de la PWA. Aquí no va nada secreto: ni API keys ni DATABASE_URL.
import { API_URL } from './env.js';

function leer(key, def) {
  try {
    return localStorage.getItem(key) ?? def;
  } catch {
    return def;
  }
}

export const CONFIG = {
  // En producción sale de VITE_API_URL (ver build.mjs y js/env.js).
  // Vacío = mismo origen: en local serve.py reenvía /api/* al backend.
  // Para probar contra otro backend: localStorage.setItem('API_BASE', 'https://host')
  API_BASE: String(leer('API_BASE', API_URL)).replace(/\/+$/, ''),
  TIENDA_ID: Number(leer('TIENDA_ID', 1)),
  // Cada cuánto reintentar la sincronización si quedan ventas pendientes (ms).
  SYNC_INTERVAL_MS: 30_000,
};

// valor = lo que se manda en metodo_pago; etiqueta = lo que ve el tendero.
export const METODOS_PAGO = [
  { valor: 'efectivo', etiqueta: 'Efectivo' },
  { valor: 'digital', etiqueta: 'Digital / QR' },
  { valor: 'fiado', etiqueta: 'Fiado' },
];

// Catálogo de productos (copia de /docs/catalogo_productos.json, ver README).
export const CATALOGO_URL = './data/catalogo_productos.json';

// Cuántos botones rápidos se muestran cuando el buscador está vacío.
export const BOTONES_RAPIDOS = 12;

// PIN de respaldo para el Resumen: solo se usa sin conexión cuando el backend todavía
// no ha validado ningún PIN en este dispositivo (ver validarPin en api.js).
export const PIN = leer('PIN', '1234');
