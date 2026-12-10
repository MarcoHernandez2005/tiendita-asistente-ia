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
- [ ] 
## 3. Estado y Pendientes de Validación en Vivo
- [ ] **Backend (`Marco`):** Confirmar URL activa y verificar `GET /api/productos/1` (100 productos con `proveedor` y `stock_minimo`) y `GET /api/resumen/1`.
- [ ] **PWA (`Darshan`):** Obtener URL de despliegue para ejecutar Caso 1 (modo avión) y Caso 2 (anti-duplicados con `client_tx_id`).
- [ ] **WhatsApp IA (`Libni`):** Obtener número/enlace del bot de prueba para ejecutar las 3 fotos de `/docs/hoja_de_corte.html`, los 2 audios y el Caso 3 y Caso 4.

**Nota de avance (Miércoles 9 de diciembre):** Estructura de QA lista en la rama `docs/integracion-qa`. Queda pendiente recibir los enlaces públicos del equipo para capturar los porcentajes reales de OCR/voz y marcar las casillas de los casos punta a punta.
