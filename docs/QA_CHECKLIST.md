# QA Checklist — Integración Core (Miércoles 9 de Diciembre)

## 1. Pruebas OCR y Voz (Meta: >= 85% de campos sin error)
- [ ] Foto Hoja 1 -> Esperado: ___ | Obtenido: ___ | Correctos: ___/___
- [ ] Foto Hoja 2 -> Esperado: ___ | Obtenido: ___ | Correctos: ___/___
- [ ] Foto Hoja 3 -> Esperado: ___ | Obtenido: ___ | Correctos: ___/___
- [ ] Audio 1 -> Esperado: ___ | Obtenido: ___ | Correctos: ___/___
- [ ] Audio 2 -> Esperado: ___ | Obtenido: ___ | Correctos: ___/___
- [ ] Porcentaje total de acierto: ____%

## 2. Casos Punta a Punta
- [ ] Caso 1 (Modo avión): 2 ventas (efectivo y digital) en celular sin red -> Pendientes -> Quitar modo avión -> Llegan a Supabase.
- [ ] Caso 2 (Anti-duplicados): Tocar dos veces rápido Enviar/Sincronizar -> Solo 1 registro por `client_tx_id`.
- [ ] Caso 3 (Corte WhatsApp): Mandar foto al bot -> Confirmar si pide botón -> Se actualiza Resumen en la PWA.
- [ ] Caso 4 (Seguridad y política Meta): Resumen pide PIN (`1234`) y el bot rechaza temas fuera de la tienda.

## 3. Resultados de Pruebas en Vivo (Miércoles 9 de diciembre)
- [x] **Backend salud y catálogo (`tienda_id = 1`):** `/health` responde `{"status":"ok"}` y `GET /api/productos/1` responde `200` con productos, `stock_actual`, `stock_minimo` y `proveedor`.
- [x] **Seguridad PIN (`POST /api/auth/pin`):** PIN `1234` para `tienda_id: 1` responde `200` (`{"status": "ok", "valid": true}`).
- [x] **Resumen y alertas (`GET /api/resumen/1`):** Responde `200` con ventas del día, `fiados_pendientes` y `stock_bajo` con sugerencia de pedido.
- [x] **Corte por lote (`POST /api/cortes/lote`):** Responde `200` con `corte_id: 15` para `tienda_id: 1` (`whatsapp_numero: "5215573676213"`) y devuelve alertas de `stock_bajo`.
- [ ] **Pruebas OCR / Voz y política Meta en WhatsApp (`Libni`):** Pendiente de reinicio de créditos del bot para enviar las 3 fotos de `/docs/hoja_de_corte.html`, los 2 audios y validar confirmación / rechazo de temas fuera de la tienda.
- [ ] **Pruebas PWA Modo avión y Anti-duplicados (`Darshan`):** Pendiente de enlace público de la PWA para probar ventas sin red, sincronización y deduplicación por `client_tx_id`.
