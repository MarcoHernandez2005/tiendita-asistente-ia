# Contrato de Datos (API Contract)

## 1. IA / WhatsApp -> Backend (Corte por lote)
`POST /api/cortes/lote`

```json
{
  "whatsapp_numero": "5215512345678",
  "ventas_totales": 3450.00,
  "gastos": [
    { "concepto": "Bimbo", "monto": 1200.00 }
  ],
  "fiados": [
    { "cliente": "Don Pepe", "monto": 180.00 }
  ],
  "confianza": 0.92
}
```

## 2. PWA Offline -> Backend (Sincronización de ventas)
`POST /api/ventas/sync`

```json
{
  "tienda_id": 1,
  "ventas": [
    {
      "client_tx_id": "550e8400-e29b-41d4-a716-446655440000",
      "total": 45.00,
      "metodo_pago": "efectivo",
      "fecha": "2026-12-08T14:30:00Z",
      "items": [
        { "producto_id": 3, "cantidad": 2 }
      ]
    }
  ]
}
```

Respuesta:

```json
{
  "status": "ok",
  "procesadas": 1,
  "insertadas": 1,
  "duplicadas": 0,
  "productos_no_encontrados": []
}
```

`producto_id` es el `id` de `docs/catalogo_productos.json`. Si alguno no existe en la tienda, la venta
se guarda igual pero su stock no se descuenta, y el id aparece en `productos_no_encontrados`.

## 3. Backend -> PWA (Tablero, fiados y sugerencias)
`GET /api/resumen/1`

```json
{
  "ventas_hoy": 3450.00,
  "efectivo_caja": 2800.00,
  "pagos_digitales": 650.00,
  "stock_bajo": [
    { "nombre": "Coca-Cola 600ml", "stock_actual": 3, "sugerencia_pedir": 24 }
  ],
  "fiados_pendientes": [
    { "cliente": "Don Pepe", "total_deuda": 180.00, "dias": 2 }
  ]
}
```