# Empleados y vehículos (ERS v1.1 §6.10)

Módulo de apoyo con el alcance mínimo que necesitan los traslados con vehículo y
conductor (Etapa 3) y las entregas de ventas (Etapa 8). Recursos Humanos y Nómina
siguen fuera del alcance.

## Modelo

### `employees`

| Campo | Notas |
|---|---|
| `code` | `EMP-000001`, automático por empresa |
| `first_names`, `last_names` | Obligatorios |
| `dui` | Opcional, único por empresa. Formato `########-#` con dígito verificador (`core/validation/sv-documents.js`); se acepta sin guion y se normaliza |
| `email`, `phone`, `job_title` | Opcionales |
| `branch_id` | Sucursal de adscripción, activa y de la misma empresa (FK compuesta) |
| `is_driver`, `driver_license_number`, `driver_license_expires_at` | Si `is_driver`, número y vencimiento son obligatorios |
| `membership_id` | Usuario del sistema opcional. FK compuesta a `company_memberships` |
| `is_active` | Estado |

### `vehicles`

| Campo | Notas |
|---|---|
| `code` | `VEH-000001`, automático por empresa |
| `plate` | Única por empresa. Se guarda en mayúsculas con espacios normalizados (`p123 - 456` → `P123-456`) |
| `brand`, `model`, `year`, `vehicle_type` (`PICKUP, PANEL, TRUCK, MOTORCYCLE, OTHER`), `capacity_kg` | Datos del vehículo |
| `responsible_employee_id` | Opcional; empleado activo de la empresa |
| `base_warehouse_id` | Almacén base operativo, activo y de la misma empresa |

### `vehicle_locations` y `inventory_locations` (§6.9.9.1–2)

Al crear un vehículo, en la **misma transacción**, se crean:

1. su `vehicle_location` (única por vehículo, `warehouse_id` = almacén base);
2. su `inventory_location` con `location_type = VEHICLE`.

`inventory_locations` exige exactamente una referencia según el tipo (CHECK
`inventory_locations_single_reference_chk`). Desde la Etapa 2 cada ubicación
física tiene también su fila `WAREHOUSE`, y saldos y Kardex apuntan a
`inventory_location_id` (ver `inventory.md`).

Cambiar el almacén base actualiza `vehicle_locations.warehouse_id`. Activar o
desactivar el vehículo sincroniza `is_active` en sus dos ubicaciones.

## Reglas

- **RN-EMP-001**: un empleado puede no tener usuario; un usuario (membership) solo se vincula a un empleado por empresa.
- **RN-EMP-002**: un conductor es asignable solo si está activo, es conductor y su licencia vence en la fecha de la operación o después. Implementado en `driverAvailabilityError(employee, date)` (`employees.service.js`) para uso de traslados y entregas.
- **RN-EMP-003**: no hay borrado; se desactiva.
- Decisión Nexora: no se desactiva un empleado responsable de vehículos activos (primero se reasigna el responsable).
- No se desactiva un vehículo con existencias en tránsito, traslados o entregas activos, ni se cambia su almacén base con mercancía en tránsito o traslados activos. `countActiveUsage` cuenta existencias en tránsito y traslados activos; las entregas se sumarán en la Etapa 8. Tampoco se desactiva un empleado que conduce un traslado activo.
- Los recursos de otra empresa responden `404`. Actualizaciones con `expectedUpdatedAt` → `409 STALE_WRITE`.

## Endpoints

```text
GET    /api/v1/employees            employees.read
GET    /api/v1/employees/:id        employees.read
POST   /api/v1/employees            employees.create
PUT    /api/v1/employees/:id        employees.update
PATCH  /api/v1/employees/:id/status employees.change_status

GET    /api/v1/vehicles             vehicles.read
GET    /api/v1/vehicles/:id         vehicles.read
POST   /api/v1/vehicles             vehicles.create
PUT    /api/v1/vehicles/:id         vehicles.update
PATCH  /api/v1/vehicles/:id/status  vehicles.change_status
```

Filtros: empleados por `search`, `branchId`, `isDriver`, `isActive`; vehículos
por `search`, `baseWarehouseId`, `vehicleType`, `isActive`.

## Permisos y roles

OWNER y ADMIN reciben los ocho permisos; OPERATOR y READ_ONLY, `employees.read` y
`vehicles.read`. La migración `20261203000000_employees_vehicles` los asigna también
a los roles de empresas existentes.

## Auditoría

Acciones `EMPLOYEE.CREATED|UPDATED|STATUS_CHANGED` y `VEHICLE.*`; historial de
cambios con `entityType` `employee` y `vehicle` (esquema `companies`).
