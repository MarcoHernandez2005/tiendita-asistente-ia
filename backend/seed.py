import json
import os
from pathlib import Path
import psycopg2
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")
load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("Falta DATABASE_URL en el archivo .env")

CATALOGO_PATH = ROOT_DIR / "docs" / "catalogo_productos.json"

conn_kwargs = {}
if "sslmode=" not in DATABASE_URL and "localhost" not in DATABASE_URL and "127.0.0.1" not in DATABASE_URL:
    conn_kwargs["sslmode"] = "require"


def main():
    with open(CATALOGO_PATH, "r", encoding="utf-8") as f:
        productos = json.load(f)

    conn = psycopg2.connect(DATABASE_URL, **conn_kwargs)
    try:
        with conn:
            with conn.cursor() as cur:
                # 1. Insertar tienda de prueba (id = 1)
                cur.execute(
                    """
                    INSERT INTO tiendas (id, nombre, dueno, whatsapp_numero, pin_seguridad)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (id) DO NOTHING;
                    """,
                    (1, "Tiendita La Esquina", "Don Pepe", "5215512345678", "1234"),
                )
                cur.execute(
                    """
                    SELECT setval(
                        pg_get_serial_sequence('tiendas', 'id'),
                        COALESCE((SELECT MAX(id) FROM tiendas), 1)
                    );
                    """
                )

                # 2. Consultar códigos existentes para evitar duplicados
                cur.execute(
                    "SELECT codigo_barras FROM productos WHERE tienda_id = %s;",
                    (1,),
                )
                existentes = {row[0] for row in cur.fetchall() if row[0]}

                # Códigos de ejemplo con stock bajo inicial para pruebas de /resumen/1
                stock_bajo_demo = {
                    "7501055302452": 3,  # Refresco Cola 600ml
                    "7501000111206": 2,  # Pan Blanco Grande 680g
                    "7501020515305": 4,  # Leche Entera 1L
                }

                insertados = 0
                for item in productos:
                    codigo = item["codigo_barras"]
                    if codigo in existentes:
                        continue

                    precio_venta = float(item["precio_venta"])
                    costo_compra = round(precio_venta * 0.75, 2)
                    stock_minimo = 5
                    stock_actual = stock_bajo_demo.get(codigo, 20)

                    cur.execute(
                        """
                        INSERT INTO productos (
                            tienda_id, codigo_barras, nombre, precio_venta,
                            costo_compra, stock_actual, stock_minimo, proveedor
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s);
                        """,
                        (
                            1,
                            codigo,
                            item["nombre"],
                            precio_venta,
                            costo_compra,
                            stock_actual,
                            stock_minimo,
                            item.get("proveedor"),
                        ),
                    )
                    insertados += 1

        print(f"Seed completado. Tienda 1 lista. Productos insertados: {insertados} (total catálogo: {len(productos)}).")
    finally:
        conn.close()


if __name__ == "__main__":
    main()