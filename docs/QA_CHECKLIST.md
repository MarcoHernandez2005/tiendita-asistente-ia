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
