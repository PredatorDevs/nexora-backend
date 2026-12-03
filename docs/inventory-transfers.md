# Traslados de inventario — ERS v1.1 (§6.9.13, §6.9.20–22)

## Objetivo

Un traslado mueve cantidades de uno o varios lotes entre almacenes de la misma
compañía usando un vehículo y un conductor. Durante el viaje la mercancía queda
en la ubicación de tránsito del vehículo (`inventory_locations` tipo `VEHICLE`).
Los traslados conservan lote y costo y no alteran el costo promedio, salvo la
baja de discrepancias resueltas.

## Modelo

`inventory_transfers`: código, tipo (`TRANSFER` | `RELOCATION`), almacenes,
`vehicle_id`, `driver_employee_id`, `transfer_date`, estado, notas de
discrepancia (`incident_notes`) y resolución, y usuario/fecha de creación,
autorización, despacho, recepción, discrepancia, resolución y cancelación.

`inventory_transfer_details` por línea: lote, ubicación origen y destino,
`quantity_requested`, `quantity_dispatched`, `quantity_received`,
`quantity_discrepancy`, `quantity_written_off`, `discrepancy_type`
(`SHORTAGE` | `DAMAGE`) y notas.

Cantidades derivadas (`lineQuantities` en el servicio):

```text
por recibir  = despachado − recibido − discrepancia
sin resolver = discrepancia − dado de baja
en vehículo  = despachado − recibido − dado de baja
```

## Estados

```text
DRAFT -> AUTHORIZED -> IN_TRANSIT -> PARTIALLY_RECEIVED -> RECEIVED
  |          |              \______________ WITH_DISCREPANCY _/
  +----------+--> CANCELLED
```

- `DRAFT`: documento creado; no cambia existencias. Vehículo y conductor opcionales.
- `AUTHORIZED`: vehículo y conductor obligatorios y validados.
- `IN_TRANSIT`: despachado; la mercancía está en el vehículo.
- `PARTIALLY_RECEIVED`: queda cantidad por recibir.
- `WITH_DISCREPANCY`: hay faltantes o daños sin resolver.
- `RECEIVED`: no queda nada por recibir ni por resolver.
- `CANCELLED`: solo desde `DRAFT` o `AUTHORIZED`.

Tras cada recepción o resolución el estado se calcula así: `WITH_DISCREPANCY`
si queda algo sin resolver; si no, `PARTIALLY_RECEIVED` si queda algo por
recibir; si no, `RECEIVED`. Todas las transiciones exigen `expectedUpdatedAt`
y bloquean la cabecera (`SELECT … FOR UPDATE`).

## Reglas

- **Autorizar**: el vehículo está activo y su ubicación de tránsito también; el
  conductor es empleado activo con licencia vigente a la `transfer_date`
  (RN-EMP-002); ni el vehículo ni el conductor tienen otro traslado activo
  (`AUTHORIZED`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`, `WITH_DISCREPANCY`). Se
  vuelve a validar el stock del origen.
- **Despachar**: por defecto la cantidad solicitada; puede indicarse menos por
  línea. Por línea: `TRANSFER_OUT` en la ubicación origen y `TRANSFER_IN` en el
  vehículo (almacén del movimiento = almacén base del vehículo).
- **Recibir** (parcial o total): cantidad ≤ por recibir. Por línea:
  `TRANSFER_OUT` del vehículo y `TRANSFER_IN` en la ubicación destino.
- **Reportar discrepancia**: cantidad ≤ por recibir, tipo y motivo. La
  mercancía sigue en el vehículo hasta resolverse.
- **Resolver**: da de baja del vehículo lo no resuelto con un movimiento
  `ADJUSTMENT_OUT` (referencia `TRANSFER`) y reduce el costo promedio.
- Un empleado que conduce un traslado activo no puede desactivarse; el vehículo
  informa existencias en tránsito y traslados activos (`countActiveUsage`).
- Las existencias del vehículo no aparecen en la consulta de stock de almacenes.

**Fuera de alcance:** recibir más de lo despachado (sobrante). Se registra con un
ajuste de entrada autorizado.

**Traslados heredados (v1.0):** la migración convirtió `PREPARATION`→`DRAFT` e
`INCIDENT`→`WITH_DISCREPANCY` y fijó las cantidades despachadas/recibidas. Los
despachados sin vehículo se reciben o resuelven sin mover saldo de vehículo.

## Reubicación interna

`POST /inventory-transfers/relocations` (`inventory.relocations_create`) crea un
documento `RELOCATION` completado de inmediato, con salida y entrada entre dos
ubicaciones distintas del mismo almacén.

## API

```text
GET  /api/v1/inventory-transfers                 (status, transferType, vehicleId, almacenes, search)
GET  /api/v1/inventory-transfers/transit         (vehicleId)
GET  /api/v1/inventory-transfers/:id
POST /api/v1/inventory-transfers
POST /api/v1/inventory-transfers/relocations
POST /api/v1/inventory-transfers/:id/authorize      { vehicleId?, driverEmployeeId? }
POST /api/v1/inventory-transfers/:id/dispatch       { lines?: [{ detailId, quantity }] }
POST /api/v1/inventory-transfers/:id/receive        { lines: [{ detailId, quantity, notes? }] }
POST /api/v1/inventory-transfers/:id/discrepancies  { reason, lines: [{ detailId, quantity, type, notes? }] }
POST /api/v1/inventory-transfers/:id/resolve        { notes }
POST /api/v1/inventory-transfers/:id/cancel         { reason }
```

## Permisos

```text
inventory.read                 listado y detalle
inventory.transfers_create
inventory.transfers_authorize
inventory.transfers_dispatch
inventory.transfers_receive    recepción y reporte de discrepancias
inventory.transfers_resolve
inventory.transfers_cancel
inventory.transit_read         consulta de mercancía en tránsito
inventory.relocations_create
```
