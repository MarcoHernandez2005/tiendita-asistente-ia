## Comparativa de Innovación y Viabilidad

| Criterio | Treinta / Kyte | Chatbots Tradicionales | Asistente IA para Tienditas (`tiendita-asistente-ia`) |
| :--- | :--- | :--- | :--- |
| **Operación sin internet** | Limitada o dependiente de conexión/sesión | Sin soporte offline real | **PWA Offline-First** con Service Worker e IndexedDB y sincronización deduplicada (`client_tx_id`) |
| **Registro de cierre diario** | Captura manual lenta campo por campo | Flujos rígidos o respuestas genéricas | **Multimodal en WhatsApp** (foto de hoja de corte + nota de voz) hacia JSON estructurado con confirmación si baja la confianza |
| **Control de fiados y stock** | Registro separado sin alerta de resurtido | Sin cálculo de reposición | **Corte diario integrado** con alertas de stock bajo (`stock_actual <= stock_minimo`) y cartera de fiados |
| **Rentabilidad y costos (2026)** | Planes o comisiones recurrentes | Costo por interacción continua | **Corte por lote al cierre** para optimizar llamadas a APIs y proteger márgenes del negocio |

---
Repo en construcción:
```
  ,-.       _,---._ __  / \
 /  )    .-'       `./ /   \
(  (   ,'            `/    /|
 \  `-"             \'\   / |
  `.              ,  \ \ /  |
   /`.          ,'-`----Y   |
  (            ;        |   '
  |  ,-.    ,-'         |  /
  |  | (   |            | /
  )  |  \  `.___________|/
  `--'   `--'
```
