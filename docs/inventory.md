# Inventario — ERS v1.0

## Objetivo y alcance

El módulo controla existencias físicas por empresa, producto, lote, almacén y
ubicación. Mantiene un Kardex inmutable y el costo promedio ponderado global
por producto dentro de cada empresa.

Todas las operaciones se ejecutan en el contexto de la compañía autenticada.
Las relaciones compuestas con `company_id` impiden cruzar productos, compras,
almacenes, ubicaciones y lotes entre tenants.

El corte actual incluye:

- ingreso al inventario desde recepciones verificadas o cerradas;
- creación de lotes y conversión a la unidad base de inventario;
- costo directo o costo definitivo procedente de un retaceo cerrado;
- asignación inicial del lote a ubicaciones;
- consulta de existencias, lotes, Kardex y costo promedio;
- generación de etiquetas PDF y trazabilidad de reimpresiones;
- traslados entre almacenes, descritos en `docs/inventory-transfers.md`.
- ajustes autorizados y reversión de sus movimientos, descritos en
  `docs/inventory-adjustments.md`.

Los traslados usan la ubicación de tránsito del vehículo (v1.1). Las ventas y
devoluciones todavía no forman parte del flujo operativo disponible.

## Modelo de datos

### `inventory_lots`

Representa una cantidad recibida de un producto. Cada detalle real de recepción
puede originar un único lote. Conserva la unidad recibida, unidad base, factor de
conversión, cantidades y costo histórico.

El código se genera automáticamente por compañía. La combinación
`(purchase_detail_id, company_id)` es única e impide ingresar dos veces el mismo
detalle de recepción.

Estados definidos:

```text
PENDING | AVAILABLE | DEPLETED | CANCELLED
```

Los lotes creados por el flujo actual quedan `AVAILABLE`.

### `inventory_locations` (ERS v1.1 §6.9.9.2)

Catálogo unificado de ubicaciones de inventario. Cada fila referencia
exactamente una ubicación física de almacén (`location_type = WAREHOUSE`,
`location_id`) o la ubicación de tránsito de un vehículo (`VEHICLE`,
`vehicle_location_id`); lo garantiza un CHECK. Se crea en la misma transacción
que la ubicación física o el vehículo y sigue su estado `is_active`. La migración
`20261204000000_unified_inventory_locations` creó la fila WAREHOUSE de cada
ubicación existente.

### `inventory_location_details`

Es el saldo actual de un lote en una ubicación de inventario. Existe un único
registro por `(company_id, inventory_lot_id, inventory_location_id)`. No sustituye
al Kardex: representa el estado vigente y se actualiza de forma transaccional con
sus movimientos. Almacén y sucursal se obtienen de la ubicación física asociada.

### `inventory_movements`

Es el historial auditable y cronológico. Registra producto, lote, almacén,
ubicación de inventario, entrada, salida, costo, documento de origen y usuario que
confirmó la operación. `inventory_location_id` nulo representa la zona lógica de
recepción del almacén (mercancía ingresada y aún no ubicada); por eso
`warehouse_id` se conserva en el movimiento.

Los servicios siguen operando con la ubicación física (`locationId`); los
repositorios la traducen a `inventory_location_id` mediante
`src/modules/inventory/inventory-locations.js`, y las respuestas de la API
conservan los campos `location` y `locationId` (más `inventoryLocationId`).

Tipos preparados en el esquema:

```text
PURCHASE_RECEIPT
TRANSFER_OUT
TRANSFER_IN
SALE_ISSUE
CUSTOMER_RETURN
ADJUSTMENT_IN
ADJUSTMENT_OUT
REVERSAL
```

En este corte se generan `PURCHASE_RECEIPT`, `TRANSFER_OUT`, `TRANSFER_IN`,
`ADJUSTMENT_IN`, `ADJUSTMENT_OUT` y `REVERSAL`.
Los movimientos confirmados no se editan ni eliminan; las correcciones futuras
se harán mediante movimientos compensatorios.

### `inventory_cost_averages`

Mantiene un resumen valorizado único por `(company_id, product_id)`:

- existencia global;
- valor acumulado;
- costo unitario promedio.

Una entrada aplica:

```text
nueva cantidad = cantidad anterior + cantidad recibida
nuevo valor = valor anterior + costo total de la entrada
nuevo promedio = nuevo valor / nueva cantidad
```

Los traslados no modifican estos valores, salvo la baja de una discrepancia
resuelta, que es una salida (`ADJUSTMENT_OUT`).

### `inventory_label_prints`

Registra cada impresión: lote, cantidad, usuario y fecha. Cada lote requiere
**una viñeta por unidad base** (`ceil(stock_quantity)`; una fracción cuenta como
una viñeta adicional). Mientras falten viñetas, cada impresión se registra sin
motivo y no puede exceder las pendientes (se permiten varias impresiones, p. ej.
por el límite de 1000 por PDF). Con todas generadas, toda impresión es una
reimpresión: exige motivo y no suma al total generado. La etiqueta utiliza el
código interno del producto como código de barras y muestra el lote y la fecha
de recepción.

## Ingreso desde una recepción

Solo una compra `VERIFIED` o `CLOSED` puede ingresar. El backend vuelve a leer y
bloquear los datos dentro de una transacción y usa `expectedUpdatedAt` para
detectar cambios concurrentes.

El modo de costeo determina la fuente:

- `DIRECT`: costo neto del detalle de la recepción convertido a la moneda base;
- `LANDED_COST`: costo total del detalle correspondiente en un retaceo `CLOSED`.

Por cada detalle pendiente se ejecutan atómicamente estos pasos:

1. Validar la unidad recibida y convertir la cantidad a la unidad base de venta.
2. Crear el lote con trazabilidad hacia `purchase_details`.
3. Registrar un movimiento `PURCHASE_RECEIPT` en la zona lógica de recepción.
4. Actualizar el costo promedio global del producto.

La ubicación física se asigna después y **solo cuando todas las viñetas del lote
fueron generadas**; de lo contrario la API responde `409` con
`details.labelsRequired` y `details.labelsGenerated`. `GET /inventory/lots/:id`
expone ambos valores. Al ubicar una cantidad se registra una
salida de la zona de recepción y una entrada en la ubicación seleccionada. La
ubicación debe pertenecer al mismo almacén de la recepción y la suma asignada no
puede exceder la cantidad del lote.

## Consultas

```text
GET  /api/v1/inventory/stock
GET  /api/v1/inventory/kardex
GET  /api/v1/inventory/costs
GET  /api/v1/inventory/lots
GET  /api/v1/inventory/lots/:id
GET  /api/v1/inventory/eligible-receipts
POST /api/v1/inventory/receipts/:purchaseId/post
POST /api/v1/inventory/lots/:id/locations
POST /api/v1/inventory/lots/:id/labels
```

Existencias y Kardex aceptan filtros por sucursal, almacén, ubicación, producto
y lote. Kardex también admite tipo de movimiento y rango de fechas. Los
resultados se paginan con el contrato estándar del proyecto.

## Permisos

```text
inventory.read
inventory.lots_read
inventory.receive
inventory.labels_print
inventory.locations_assign
inventory.kardex_read
inventory.costs_read
```

```text
inventory.adjustments_create
inventory.adjustments_approve
inventory.movements_reverse
```

La API valida permisos independientemente de la visibilidad del menú.

## Invariantes

- Nunca se acepta un identificador perteneciente a otra compañía.
- Un detalle de recepción solo puede originar un lote.
- No se asigna a ubicaciones más cantidad que la disponible en el lote.
- No se asigna a ubicaciones un lote sin todas sus viñetas generadas.
- La ubicación inicial pertenece al almacén de la recepción.
- El Kardex se agrega; no se modifica ni elimina.
- Saldos, movimiento y costo promedio se actualizan en una transacción.
- Los traslados no recalculan el costo promedio (excepto la baja de discrepancias).
- La consulta de existencias solo muestra ubicaciones de almacén; lo que está en
  vehículos se consulta en `GET /inventory-transfers/transit`.

## Pendientes de la v1.0

- integración con salidas de venta y devoluciones aceptadas;
- conciliación administrativa asistida entre saldos y Kardex.

