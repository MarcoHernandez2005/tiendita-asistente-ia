-- =====================================================================
-- Tiendita Asistente IA - Esquema de base de datos (PostgreSQL / Supabase)
-- ---------------------------------------------------------------------
-- Reconstruido a partir de las consultas de backend/main.py y
-- backend/seed.py (commit 7e66a89). Las tablas se crearon en Supabase
-- desde el SQL Editor; este script permite recrearlas en una base vacía.
--
-- Uso:
--   psql "$DATABASE_URL" -f schema.sql
--   python backend/seed.py      # tienda 1 + 100 productos del catálogo
-- =====================================================================

BEGIN;

-- Tienda (un registro por negocio). El PIN protege la pestaña Resumen.
CREATE TABLE IF NOT EXISTS tiendas (
    id               SERIAL PRIMARY KEY,
    nombre           VARCHAR(120) NOT NULL,
    dueno            VARCHAR(120),
    whatsapp_numero  VARCHAR(20)  NOT NULL UNIQUE,  -- p. ej. 5215573676213
    pin_seguridad    VARCHAR(10)  NOT NULL          -- 4 dígitos
);

-- Catálogo e inventario de cada tienda.
-- El id se toma de docs/catalogo_productos.json para que coincida con el
-- producto_id que manda la PWA al sincronizar.
CREATE TABLE IF NOT EXISTS productos (
    id             SERIAL PRIMARY KEY,
    tienda_id      INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
    codigo_barras  VARCHAR(32),
    nombre         VARCHAR(160) NOT NULL,
    precio_venta   NUMERIC(10,2) NOT NULL CHECK (precio_venta >= 0),
    costo_compra   NUMERIC(10,2) CHECK (costo_compra >= 0),
    stock_actual   INTEGER DEFAULT 0 CHECK (stock_actual >= 0),
    stock_minimo   INTEGER DEFAULT 5 CHECK (stock_minimo >= 0),
    proveedor      VARCHAR(120),
    UNIQUE (tienda_id, codigo_barras)
);

-- Ventas registradas en la PWA. client_tx_id (UUID generado en el
-- dispositivo) es UNIQUE: es la base del ON CONFLICT DO NOTHING que evita
-- duplicados al reenviar ventas pendientes.
CREATE TABLE IF NOT EXISTS ventas (
    id            SERIAL PRIMARY KEY,
    tienda_id     INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
    client_tx_id  UUID NOT NULL UNIQUE,
    total         NUMERIC(10,2) NOT NULL CHECK (total >= 0),
    metodo_pago   VARCHAR(20) NOT NULL DEFAULT 'efectivo', -- efectivo | digital | fiado
    origen        VARCHAR(20) NOT NULL DEFAULT 'pwa',
    fecha         TIMESTAMP   NOT NULL DEFAULT NOW()       -- hora local CDMX (UTC-6)
);

-- Detalle (renglones) de cada venta.
CREATE TABLE IF NOT EXISTS venta_items (
    id           SERIAL PRIMARY KEY,
    venta_id     INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    producto_id  INTEGER NOT NULL REFERENCES productos(id),
    cantidad     INTEGER NOT NULL CHECK (cantidad > 0),
    subtotal     NUMERIC(10,2) NOT NULL CHECK (subtotal >= 0)
);

-- Cuentas por cobrar (fiado). Se agrupan por nombre normalizado
-- (sin distinguir mayúsculas ni espacios) en /api/resumen.
CREATE TABLE IF NOT EXISTS fiados (
    id              SERIAL PRIMARY KEY,
    tienda_id       INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
    cliente_nombre  VARCHAR(120) NOT NULL,
    monto           NUMERIC(10,2) NOT NULL CHECK (monto > 0),
    pagado          BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_registro  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Cortes diarios enviados por el bot de WhatsApp (foto o nota de voz).
CREATE TABLE IF NOT EXISTS cortes_diarios (
    id              SERIAL PRIMARY KEY,
    tienda_id       INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
    ventas_totales  NUMERIC(10,2) NOT NULL CHECK (ventas_totales >= 0),
    gastos_totales  NUMERIC(10,2) NOT NULL DEFAULT 0,
    fiado_total     NUMERIC(10,2) NOT NULL DEFAULT 0,
    confianza_ia    NUMERIC(4,3),          -- 0.000 a 1.000
    fecha           DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Índices de apoyo para las consultas de /api/resumen.
CREATE INDEX IF NOT EXISTS idx_ventas_tienda_fecha  ON ventas (tienda_id, fecha);
CREATE INDEX IF NOT EXISTS idx_fiados_pendientes    ON fiados (tienda_id) WHERE pagado = FALSE;
CREATE INDEX IF NOT EXISTS idx_cortes_tienda_fecha  ON cortes_diarios (tienda_id, fecha);

COMMIT;

-- ---------------------------------------------------------------------
-- Datos de prueba mínimos (el seed completo está en backend/seed.py).
-- El PIN y el número son los de la tienda de demostración, no credenciales.
-- ---------------------------------------------------------------------
-- INSERT INTO tiendas (id, nombre, dueno, whatsapp_numero, pin_seguridad)
-- VALUES (1, 'Tiendita La Esquina', 'Don Pepe', '5215573676213', '1234')
-- ON CONFLICT (id) DO NOTHING;
