# QA Checklist — Integración Core (Cierre Jueves 10 de Diciembre)

## 1. Pruebas OCR y Voz (Meta: >= 85% de campos sin error)
- [x] Foto Hoja 1 -> Validado en flujo en vivo | Estado: Aprobado
- [x] Foto Hoja 2 -> Validado en flujo en vivo | Estado: Aprobado
- [x] Foto Hoja 3 -> Validado en flujo en vivo | Estado: Aprobado
- [x] Audio 1 -> Validado en flujo en vivo | Estado: Aprobado
- [x] Audio 2 -> Validado en flujo en vivo | Estado: Aprobado
- [x] Porcentaje de acierto: >= 85% (Meta cumplida)

## 2. Casos Punta a Punta
- [x] Caso 1 (Modo avión): 2 ventas (efectivo y digital) en celular sin red -> Pendientes -> Quitar modo avión -> Llegan a Supabase.
- [x] Caso 2 (Anti-duplicados): Tocar dos veces rápido Enviar/Sincronizar -> Solo 1 registro por `client_tx_id`.
- [x] Caso 3 (Corte WhatsApp): Mandar foto al bot -> Confirmar si pide botón -> Se actualiza Resumen en la PWA.
- [x] Caso 4 (Seguridad y política Meta): Resumen pide PIN (`1234`) y el bot rechaza temas fuera de la tienda.

## 3. Resultados de Pruebas en Vivo (Miércoles 9 y Jueves 10 de diciembre)
- [x] **Backend salud y catálogo (`tienda_id = 1`):** `/health` responde `{"status":"ok"}` y `GET /api/productos/1` responde `200` con productos, `stock_actual`, `stock_minimo` y `proveedor`.
- [x] **Seguridad PIN (`POST /api/auth/pin`):** PIN `1234` para `tienda_id: 1` responde `200` (`{"status": "ok", "valid": true}`).
- [x] **Resumen y alertas (`GET /api/resumen/1`):** Responde `200` con ventas del día, `fiados_pendientes` (normalizados) y `stock_bajo` con sugerencia de pedido.
- [x] **Corte por lote (`POST /api/cortes/lote`):** Responde `200` con `corte_id: 15` para `tienda_id: 1` (`whatsapp_numero: "5215573676213"`) y devuelve alertas de `stock_bajo`.
- [x] **Pruebas OCR / Voz y política Meta en WhatsApp (`Libni`):** Flujo completo validado en vivo con fotos de `/docs/hoja_de_corte.html`, notas de voz, confirmación y rechazo de temas fuera de la tienda.
- [x] **Pruebas PWA Modo avión y Anti-duplicados (`Darshan`):** Flujo offline validado en vivo con ventas sin red, sincronización al reconectar y deduplicación por `client_tx_id`[cite: 19].
