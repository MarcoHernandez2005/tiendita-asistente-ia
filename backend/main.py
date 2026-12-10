import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional
from uuid import UUID

import psycopg2
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from psycopg2.extras import RealDictCursor
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")
load_dotenv()

CDMX_TZ = timezone(timedelta(hours=-6))

app = FastAPI(title="Tiendita Asistente IA API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_connection():
    database_url = os.getenv("DATABASE_URL")
    if not database_url:
        raise HTTPException(status_code=500, detail="DATABASE_URL no está configurada")

    conn_kwargs = {}
    if "sslmode=" not in database_url and "localhost" not in database_url and "127.0.0.1" not in database_url:
        conn_kwargs["sslmode"] = "require"

    return psycopg2.connect(database_url, **conn_kwargs)


def parse_fecha_cdmx(fecha_str: Optional[str]) -> datetime:
    if not fecha_str:
        return datetime.now(CDMX_TZ).replace(tzinfo=None)
    normalizada = fecha_str.strip().replace("Z", "+00:00")
    dt = datetime.fromisoformat(normalizada)
    if dt.tzinfo is not None:
        dt = dt.astimezone(CDMX_TZ)
    return dt.replace(tzinfo=None)


def consultar_stock_bajo(cur, tienda_id: int):
    cur.execute(
        """
        SELECT
            nombre,
            COALESCE(stock_actual, 0) AS stock_actual,
            GREATEST(COALESCE(stock_minimo, 5) * 3 - COALESCE(stock_actual, 0), 1) AS sugerencia_pedir
        FROM productos
        WHERE tienda_id = %s
          AND COALESCE(stock_actual, 0) <= COALESCE(stock_minimo, 5)
        ORDER BY stock_actual ASC, nombre ASC;
        """,
        (tienda_id,),
    )
    return [
        {
            "nombre": row["nombre"],
            "stock_actual": int(row["stock_actual"]),
            "sugerencia_pedir": int(row["sugerencia_pedir"]),
        }
        for row in cur.fetchall()
    ]

def normalizar_cliente(nombre: str) -> str:
    limpio = " ".join(nombre.strip().split())
    return limpio.title() if limpio else ""

# ---------- Modelos Pydantic ----------

class ItemVenta(BaseModel):
    producto_id: int
    cantidad: int = Field(gt=0)
    subtotal: Optional[float] = Field(default=None, ge=0)


class VentaSyncItem(BaseModel):
    client_tx_id: UUID
    total: float = Field(ge=0)
    metodo_pago: str = "efectivo"
    fecha: Optional[str] = None
    cliente_nombre: Optional[str] = None
    items: List[ItemVenta] = []


class VentasSyncPayload(BaseModel):
    tienda_id: int
    ventas: List[VentaSyncItem]


class GastoCorte(BaseModel):
    concepto: str
    monto: float = Field(ge=0)


class FiadoCorte(BaseModel):
    cliente: str
    monto: float = Field(gt=0)


class CorteLotePayload(BaseModel):
    whatsapp_numero: str
    ventas_totales: float = Field(ge=0)
    gastos: List[GastoCorte] = []
    fiados: List[FiadoCorte] = []
    confianza: Optional[float] = None


class PinAuthPayload(BaseModel):
    tienda_id: int = 1
    pin: str


# ---------- Endpoints ----------

@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/productos/{tienda_id}")
def listar_productos(tienda_id: int):
    conn = get_connection()
    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT id FROM tiendas WHERE id = %s;", (tienda_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Tienda no encontrada")

            cur.execute(
                """
                SELECT
                    id,
                    codigo_barras,
                    nombre,
                    precio_venta,
                    COALESCE(stock_actual, 0) AS stock_actual,
                    COALESCE(stock_minimo, 5) AS stock_minimo,
                    proveedor
                FROM productos
                WHERE tienda_id = %s
                ORDER BY id ASC;
                """,
                (tienda_id,),
            )
            return [
                {
                    "id": int(row["id"]),
                    "codigo_barras": row["codigo_barras"],
                    "nombre": row["nombre"],
                    "precio_venta": float(row["precio_venta"]),
                    "stock_actual": int(row["stock_actual"]),
                    "stock_minimo": int(row["stock_minimo"]),
                    "proveedor": row["proveedor"],
                }
                for row in cur.fetchall()
            ]
    finally:
        conn.close()


@app.post("/api/ventas/sync")
def sync_ventas(payload: VentasSyncPayload):
    conn = get_connection()
    insertadas = 0
    duplicadas = 0
    # producto_id que la PWA mandó pero no existen en la tienda: la venta se guarda igual,
    # pero el stock no se descuenta. Se reportan para que el desfase de IDs no pase desapercibido.
    productos_no_encontrados = set()

    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM tiendas WHERE id = %s;", (payload.tienda_id,))
                if not cur.fetchone():
                    raise HTTPException(status_code=404, detail="Tienda no encontrada")

                for venta in payload.ventas:
                    fecha_naive = parse_fecha_cdmx(venta.fecha)
                    metodo = venta.metodo_pago.strip().lower()

                    cur.execute(
                        """
                        INSERT INTO ventas (
                            tienda_id, client_tx_id, total, metodo_pago, origen, fecha
                        )
                        VALUES (%s, %s, %s, %s, %s, %s)
                        ON CONFLICT (client_tx_id) DO NOTHING
                        RETURNING id;
                        """,
                        (
                            payload.tienda_id,
                            str(venta.client_tx_id),
                            venta.total,
                            metodo,
                            "pwa",
                            fecha_naive,
                        ),
                    )
                    inserted_row = cur.fetchone()

                    if inserted_row is None:
                        duplicadas += 1
                        continue

                    venta_id = inserted_row[0]
                    insertadas += 1

                    for item in venta.items:
                        cur.execute(
                            """
                            UPDATE productos
                            SET stock_actual = GREATEST(0, COALESCE(stock_actual, 0) - %s)
                            WHERE id = %s AND tienda_id = %s
                            RETURNING precio_venta;
                            """,
                            (item.cantidad, item.producto_id, payload.tienda_id),
                        )
                        prod_row = cur.fetchone()
                        if prod_row is None:
                            productos_no_encontrados.add(item.producto_id)
                            continue

                        precio_unitario = float(prod_row[0] or 0)
                        subtotal = (
                            round(float(item.subtotal), 2)
                            if item.subtotal is not None
                            else round(precio_unitario * item.cantidad, 2)
                        )
                        cur.execute(
                            """
                            INSERT INTO venta_items (venta_id, producto_id, cantidad, subtotal)
                            VALUES (%s, %s, %s, %s);
                            """,
                            (venta_id, item.producto_id, item.cantidad, subtotal),
                        )

                    cliente_norm = normalizar_cliente(venta.cliente_nombre or "")
                    if metodo == "fiado" and cliente_norm:
                        cur.execute(
                            """
                            INSERT INTO fiados (
                                tienda_id, cliente_nombre, monto, pagado, fecha_registro
                            )
                            VALUES (%s, %s, %s, FALSE, %s);
                            """,
                            (
                                payload.tienda_id,
                                cliente_norm,
                                venta.total,
                                fecha_naive,
                            ),
                        )

        if productos_no_encontrados:
            print(
                f"[sync] tienda {payload.tienda_id}: producto_id sin coincidencia "
                f"{sorted(productos_no_encontrados)}"
            )

        return {
            "status": "ok",
            "procesadas": len(payload.ventas),
            "insertadas": insertadas,
            "duplicadas": duplicadas,
            "productos_no_encontrados": sorted(productos_no_encontrados),
        }
    finally:
        conn.close()


@app.post("/api/cortes/lote")
def registrar_corte_lote(payload: CorteLotePayload):
    conn = get_connection()
    gastos_totales = round(sum(g.monto for g in payload.gastos), 2)
    fiado_total = round(sum(f.monto for f in payload.fiados), 2)
    ganancia_estimada = round(payload.ventas_totales - gastos_totales, 2)

    try:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                numero_limpio = "".join(ch for ch in payload.whatsapp_numero if ch.isdigit())
                cur.execute(
                    """
                    SELECT id FROM tiendas
                    WHERE whatsapp_numero = %s
                       OR RIGHT(REGEXP_REPLACE(whatsapp_numero, '[^0-9]', '', 'g'), 10) = RIGHT(%s, 10)
                    LIMIT 1;
                    """,
                    (payload.whatsapp_numero, numero_limpio),
                )
                tienda_row = cur.fetchone()
                if not tienda_row:
                    raise HTTPException(
                        status_code=404,
                        detail="No existe una tienda registrada con ese número de WhatsApp",
                    )

                tienda_id = tienda_row["id"]
                ahora_cdmx = datetime.now(CDMX_TZ).replace(tzinfo=None)

                cur.execute(
                    """
                    INSERT INTO cortes_diarios (
                        tienda_id, ventas_totales, gastos_totales, fiado_total, confianza_ia, fecha
                    )
                    VALUES (%s, %s, %s, %s, %s, %s)
                    RETURNING id;
                    """,
                    (
                        tienda_id,
                        payload.ventas_totales,
                        gastos_totales,
                        fiado_total,
                        payload.confianza,
                        ahora_cdmx.date(),
                    ),
                )
                corte_id = cur.fetchone()["id"]

                for fiado in payload.fiados:
                    cliente_norm = normalizar_cliente(fiado.cliente)
                    if not cliente_norm:
                        continue
                    cur.execute(
                        """
                        INSERT INTO fiados (
                            tienda_id, cliente_nombre, monto, pagado, fecha_registro
                        )
                        VALUES (%s, %s, %s, FALSE, %s);
                        """,
                        (tienda_id, cliente_norm, fiado.monto, ahora_cdmx),
                    )

                stock_bajo = consultar_stock_bajo(cur, tienda_id)

        return {
            "status": "ok",
            "corte_id": corte_id,
            "tienda_id": tienda_id,
            "gastos_totales": gastos_totales,
            "fiado_total": fiado_total,
            "ganancia_estimada": ganancia_estimada,
            "fiados_registrados": len(payload.fiados),
            "stock_bajo": stock_bajo,
        }
    finally:
        conn.close()


@app.get("/api/resumen/{tienda_id}")
def obtener_resumen(tienda_id: int):
    conn = get_connection()
    hoy_cdmx = datetime.now(CDMX_TZ).date()

    try:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute("SELECT id FROM tiendas WHERE id = %s;", (tienda_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Tienda no encontrada")

            # Ventas del día desde PWA/ventas
            cur.execute(
                """
                SELECT
                    COALESCE(SUM(total), 0) AS ventas_hoy,
                    COALESCE(SUM(CASE WHEN LOWER(COALESCE(metodo_pago, 'efectivo')) = 'efectivo' THEN total ELSE 0 END), 0) AS efectivo_caja,
                    COALESCE(SUM(CASE WHEN LOWER(COALESCE(metodo_pago, 'efectivo')) NOT IN ('efectivo', 'fiado') THEN total ELSE 0 END), 0) AS pagos_digitales
                FROM ventas
                WHERE tienda_id = %s AND fecha::date = %s;
                """,
                (tienda_id, hoy_cdmx),
            )
            totales = cur.fetchone()
            ventas_hoy = float(totales["ventas_hoy"])
            efectivo_caja = float(totales["efectivo_caja"])
            pagos_digitales = float(totales["pagos_digitales"])

            # Respaldo: si hoy aún no hay filas en ventas, tomar cortes_diarios del día
            if ventas_hoy == 0:
                cur.execute(
                    """
                    SELECT COALESCE(SUM(ventas_totales), 0) AS total_corte
                    FROM cortes_diarios
                    WHERE tienda_id = %s AND fecha = %s;
                    """,
                    (tienda_id, hoy_cdmx),
                )
                total_corte = float(cur.fetchone()["total_corte"])
                if total_corte > 0:
                    ventas_hoy = total_corte
                    efectivo_caja = total_corte

            stock_bajo = consultar_stock_bajo(cur, tienda_id)

            # Fiados pendientes agrupados sin distinguir mayúsculas/espacios
            cur.execute(
                """
                SELECT
                    MIN(id) AS id,
                    MIN(TRIM(REGEXP_REPLACE(cliente_nombre, '[[:space:]]+', ' ', 'g'))) AS cliente,
                    SUM(monto) AS total_deuda,
                    GREATEST(0, (%s - MIN(fecha_registro)::date))::int AS dias
                FROM fiados
                WHERE tienda_id = %s
                  AND COALESCE(pagado, FALSE) = FALSE
                GROUP BY LOWER(TRIM(REGEXP_REPLACE(cliente_nombre, '[[:space:]]+', ' ', 'g')))
                ORDER BY total_deuda DESC;
                """,
                (hoy_cdmx, tienda_id),
            )
            fiados_pendientes = [
                {
                    "id": int(row["id"]),
                    "cliente": normalizar_cliente(row["cliente"]),
                    "total_deuda": float(row["total_deuda"]),
                    "dias": int(row["dias"]),
                }
                for row in cur.fetchall()
            ]

        return {
            "ventas_hoy": round(ventas_hoy, 2),
            "efectivo_caja": round(efectivo_caja, 2),
            "pagos_digitales": round(pagos_digitales, 2),
            "stock_bajo": stock_bajo,
            "fiados_pendientes": fiados_pendientes,
        }
    finally:
        conn.close()


@app.patch("/api/fiados/{fiado_id}/pagar")
def pagar_fiado(fiado_id: int):
    conn = get_connection()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT id, tienda_id, cliente_nombre FROM fiados WHERE id = %s;",
                    (fiado_id,),
                )
                row = cur.fetchone()
                if not row:
                    raise HTTPException(status_code=404, detail="Fiado no encontrado")

                _, tienda_id, cliente_nombre = row
                cur.execute(
                    """
                    UPDATE fiados
                    SET pagado = TRUE
                    WHERE tienda_id = %s
                      AND LOWER(TRIM(REGEXP_REPLACE(cliente_nombre, '[[:space:]]+', ' ', 'g'))) =
                          LOWER(TRIM(REGEXP_REPLACE(%s, '[[:space:]]+', ' ', 'g')))
                      AND COALESCE(pagado, FALSE) = FALSE;
                    """,
                    (tienda_id, cliente_nombre),
                )
                liquidados = cur.rowcount

        return {
            "status": "ok",
            "fiado_id": fiado_id,
            "cliente": normalizar_cliente(cliente_nombre),
            "pagado": True,
            "registros_liquidados": liquidados,
        }
    finally:
        conn.close()


@app.post("/api/auth/pin")
def validar_pin(payload: PinAuthPayload):
    conn = get_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT pin_seguridad FROM tiendas WHERE id = %s;",
                (payload.tienda_id,),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Tienda no encontrada")

            pin_guardado = str(row[0] or "").strip()
            if pin_guardado != payload.pin.strip():
                raise HTTPException(status_code=401, detail="PIN incorrecto")

        return {"status": "ok", "valid": True}
    finally:
        conn.close()