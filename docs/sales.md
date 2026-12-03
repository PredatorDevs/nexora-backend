# Ventas y entregas (ERS v1.1 §6.13, Etapa 8)

Migración: `20261210000000_sales_deliveries`. Módulo: `src/modules/sales`, que reutiliza `src/modules/sales-shared` y `sales-config`.

## Modelo

- `sales`: código interno `V-000001`, documento (`FCF`, `CCF`, `FEX`), punto de venta y sucursal, cliente, lista, vendedor, condición de pago, modo de entrega (`IMMEDIATE` o `SCHEDULED`), totales fiscales, total en letras y costo de venta.
  - Datos DTE: correlativo, código de generación (UUID), número de control, sello (nulo) y `dte_status`, que vale `NOT_TRANSMITTED` y pasa a `INVALIDATED` al anular o cancelar una venta ya numerada.
  - `customer_snapshot` congela los datos fiscales del receptor al emitir. `receiver_name` y `receiver_document` cubren la FCF sobre el umbral.
  - `sales_quotation_id` es único, de modo que cada cotización se convierte una sola vez. `sales_quotations.sale_id` ahora tiene FK.
- `sale_details`: descripción congelada, `price_source` (`LIST` o `MANUAL`), precio, mínimo y lista de referencia, cantidad entregada, costo unitario y costo total (promedio de lo entregado). `conversion_factor` es 1, porque el inventario se lleva en la unidad de venta.
- `sale_payments`: forma de pago con su código MH CAT-017 (01 efectivo, 02 débito, 03 crédito, 04 cheque, 05 transferencia, 08 dinero electrónico, 99 otro), monto y referencia.
- `sale_deliveries` y `sale_delivery_details`: código `ENT-000001`, almacén, tipo (`PICKUP` o `DISPATCH`, con vehículo y conductor), quién recibe, y por lote y ubicación la cantidad, el costo y el movimiento `SALE_ISSUE`.

## Flujo y reglas

```text
DRAFT → CONFIRMED → PARTIALLY_DELIVERED → DELIVERED
DRAFT | CONFIRMED (sin entregas) → CANCELLED
CONFIRMED | PARTIALLY_DELIVERED | DELIVERED → VOIDED
```

- **Borrador:** se aplican las mismas reglas de precio que en la cotización (RN-VEN-012, `sales.override_price`), el mismo cálculo fiscal y el mismo tipo de documento sugerido (RN-VEN-002).
  - Al editar, una línea igual a la guardada conserva su precio autorizado.
  - El consumidor final genérico no puede comprar al crédito.
- **Emitir** (`/confirm`, RN-VEN-006) ocurre en una sola transacción:
  - bloquea la venta y reserva el correlativo con `SELECT … FOR UPDATE`;
  - asigna el código de generación y el número de control `DTE-{tipo}-{est}{pv}-{15 dígitos}`;
  - guarda el snapshot del cliente y el total en letras.
  - Si la transacción falla, el número no se consume.
- **Pagos:** al contado, la suma de pagos debe ser igual al total. El vuelto se calcula en pantalla y no se guarda. Al crédito no se registran pagos y el vencimiento es la fecha de El Salvador más los días de crédito.
- **RN-VEN-004:** una FCF cuyo total sea mayor o igual a `final_consumer_id_threshold` exige identificar al receptor. Con el consumidor final genérico, eso significa nombre y documento de quien recibe.
- **RN-VEN-013:** si `allow_sale_below_cost` es falso, no se emite ninguna línea cuyo neto unitario quede por debajo del costo promedio vigente.
- **Entrega inmediata:** la entrega total desde el almacén por defecto del punto de venta ocurre en la misma transacción. Si no hay existencias, se revierte todo, incluido el correlativo (RN-VEN-007).
- **Entregas** (`/deliver`, RN-VEN-008):
  - Solo desde almacenes activos de la sucursal de la venta (RN-VEN-001).
  - Un despacho exige un vehículo activo y un conductor válido (licencia vigente).
  - Los saldos se bloquean y se toman por FIFO según la fecha de recepción del lote. También pueden indicarse lote y ubicación (`allocations`).
  - Cada lote genera un `SALE_ISSUE` al costo promedio vigente y actualiza saldo y `inventory_cost_averages`.
  - Se permiten entregas parciales.
- **Cancelar** (RN-VEN-010): sin movimientos de inventario; un número ya asignado queda anulado y no se reutiliza.
- **Anular** (RN-VEN-011, `sales.void`): reingresa cada entrega con `REVERSAL` al mismo costo, enlazado al movimiento original (`reversal_of_movement_id`). Las entregas quedan `REVERSED` y el DTE `INVALIDATED`.
- **Conversión de cotización** (RN-VEN-014, `POST /sales/from-quotation/:id`):
  - Acepta cotizaciones ISSUED, ACCEPTED o EXPIRED, con un punto de venta de la misma sucursal.
  - Copia las líneas con sus precios ya autorizados; si la cotización venció, recalcula con la lista vigente.
  - La cotización pasa a CONVERTED con su `sale_id`.
- Las entregas son instantáneas, así que `vehicles.countActiveUsage` sigue informando 0 entregas activas.

## API (`/api/v1/sales`)

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/`, `/:id`, `/:id/pdf`, `/product-options` | `sales.read` |
| POST/PATCH | `/`, `/:id` | `sales.create` |
| POST | `/from-quotation/:quotationId` | `sales_quotations.convert` + `sales.create` |
| POST | `/:id/confirm`, `/:id/deliver`, `/:id/cancel`, `/:id/void` | `sales.confirm`, `sales.deliver`, `sales.cancel`, `sales.void` |

- Sin `sales.view_costs`, las respuestas omiten `costTotal`, `unitCost` y `totalCost`.
- `GET /?pendingDelivery=true` lista las ventas con entregas pendientes.
- OPERADOR recibe read, create, confirm, deliver y cancel; SOLO LECTURA recibe read.
- El PDF es la representación gráfica, con número de control y código de generación:
  - en FCF, los precios se muestran con IVA incluido y sin desglosarlo;
  - en CCF, se desglosan el IVA, la retención y la percepción.
  - Lleva la marca BORRADOR o ANULADO cuando corresponde.

## Fuera de alcance

Transmisión y firma de DTE, notas de crédito y débito, devoluciones, cuentas por cobrar, reservas de stock, cierre de caja y libros de IVA (§6.13.11). En FCF no se capturan precios con IVA incluido; las listas guardan la base sin IVA.
