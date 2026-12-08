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

// Catálogo de respaldo hasta que el backend exponga productos.
// producto_id tiene que coincidir con el id de la tabla productos en Supabase.
export const PRODUCTOS_DEMO = [
  { producto_id: 1, codigo_barras: '7501055300075', nombre: 'Coca-Cola 600ml', precio_venta: 18.0 },
  { producto_id: 2, codigo_barras: '7501011115453', nombre: 'Sabritas Original 45g', precio_venta: 19.0 },
  { producto_id: 3, codigo_barras: '7501000112456', nombre: 'Gansito Marinela', precio_venta: 22.5 },
  { producto_id: 4, codigo_barras: '7501020515138', nombre: 'Leche Lala 1L', precio_venta: 28.0 },
  { producto_id: 5, codigo_barras: '7501000111206', nombre: 'Pan Bimbo Blanco', precio_venta: 45.0 },
  { producto_id: 6, codigo_barras: '0000000000006', nombre: 'Huevo (kg)', precio_venta: 42.0 },
];
