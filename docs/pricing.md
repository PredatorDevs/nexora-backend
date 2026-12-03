# Asignación de precios — ERS v1.1 §6.12

Continúa el flujo Compra → Retaceo → Costo real → **Asignación de precio** →
Precio de venta. Los precios se guardan **sin IVA**, en la unidad de venta del
producto (la misma unidad del costo promedio de inventario).

## Modelo

- **`price_lists`**: código `LP-000001`, nombre único y una sola lista
  predeterminada por empresa.
  - La migración creó la lista «General» (predeterminada) en cada empresa.
  - También se crea al dar de alta una empresa y en los seeds.
  - La predeterminada no se puede desactivar: primero hay que marcar otra.
- **`customers.price_list_id`**: lista por defecto del cliente. Si está vacía,
  se usa la predeterminada de la empresa. El consumidor final también puede
  tenerla.
- **`product_prices`**: cada propuesta y su historial.
  - Campos de precio: `unit_price`, `min_unit_price` (si no se indica, igual al
    precio) y `reference_cost` (copia del costo promedio al proponer).
  - `margin_percent` = (precio − costo) / costo × 100; queda nulo si el
    producto no tiene costo.
  - `below_cost_confirmed` marca un precio confirmado por debajo del costo.
  - Estados, vigencia (`valid_from`, `valid_to`) y usuarios que propusieron,
    aprobaron o rechazaron.

### Estados

```text
PENDING_APPROVAL -> APPROVED -> SUPERSEDED
                 -> REJECTED
```

Las propuestas nacen en `PENDING_APPROVAL`. `DRAFT` existe en el enum de la ERS
pero no se usa todavía. Por (lista, producto) solo puede haber una propuesta
pendiente.

## Reglas

- **RN-PRE-001** Al aprobar, en una sola transacción:
  - se bloquean las filas de (lista, producto);
  - el precio vigente pasa a `SUPERSEDED` con `valid_to`;
  - el nuevo queda `APPROVED` con `valid_from`.

  Así nunca hay dos precios vigentes.
- **RN-PRE-002** No se admiten precios negativos, y el mínimo no puede superar
  el precio. Un precio menor que el costo promedio exige
  `confirmBelowCost: true`; sin ella la API responde 400 con
  `details.reason = BELOW_COST`. La confirmación queda en la propuesta, en la
  bitácora y en la auditoría.
- **RN-PRE-003** El costo promedio no modifica los precios. El catálogo calcula
  el margen actual contra el costo vigente y señala:
  - `isBelowCost`: precio menor que el costo;
  - `isBelowMinimum`: margen menor que `minimumMarginPercent`.

  Ese margen mínimo llega como parámetro; en la Etapa 6 se tomará de
  `sales_settings.minimum_margin_percent`.
- **RN-PRE-004** Solo los precios `APPROVED` vigentes son aplicables:
  `productPricesRepository.findApplicablePrice` queda lista para cotizaciones y
  ventas (Etapas 7 y 8).
- **RN-PRE-005** La propuesta masiva aplica a una lista y opcionalmente filtra
  por categoría (incluye subcategorías) y marca, con un máximo de 2000
  productos.
  - Calcula sobre el costo (porcentaje = margen) o sobre el precio vigente
    (porcentaje = aumento, o rebaja si es negativo).
  - Admite un descuento máximo para el precio mínimo y el número de decimales.
  - Omite, informando el motivo, los productos con propuesta pendiente
    (`PENDING_EXISTS`), sin base de cálculo (`NO_COST`, `NO_CURRENT_PRICE`) o
    que quedarían bajo el costo sin confirmación (`BELOW_COST`).

## API

```text
GET   /api/v1/price-lists
GET   /api/v1/price-lists/:priceListId
POST  /api/v1/price-lists
PUT   /api/v1/price-lists/:priceListId
PATCH /api/v1/price-lists/:priceListId/status
PATCH /api/v1/price-lists/:priceListId/default

GET   /api/v1/product-prices/catalog   (priceListId, search, categoryId, brandId,
                                         minimumMarginPercent, onlyBelowMinimum,
                                         onlyWithoutPrice, onlyPending)
GET   /api/v1/product-prices           (priceListId, productId, status) — historial
GET   /api/v1/product-prices/:id
POST  /api/v1/product-prices           propuesta individual
POST  /api/v1/product-prices/bulk      propuesta masiva
POST  /api/v1/product-prices/approve   aprobación de varias { items: [{ id, expectedUpdatedAt }] }
POST  /api/v1/product-prices/:id/approve
POST  /api/v1/product-prices/:id/reject  { reason }
```

## Permisos

```text
price_lists.read | create | update | change_status
product_prices.read | propose | approve
```

| Rol | Permisos |
|---|---|
| OWNER, ADMIN | Todos |
| OPERATOR | Leer y proponer |
| READ_ONLY | Solo lectura |

Aprobar o rechazar requiere `product_prices.approve`, que corresponde al
Gerente General (actor 4.2).
