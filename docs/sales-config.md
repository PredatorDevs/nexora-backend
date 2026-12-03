# Configuración de ventas y puntos de venta — ERS v1.1 §6.13.3

## `sales_settings`

Una fila por empresa con los parámetros fiscales. Se guardan como datos porque
la normativa puede cambiar.

- La migración creó la fila de cada empresa existente.
- También se crea al dar de alta una empresa, en los seeds y, si faltara, al
  consultarla.

| Campo | Valor por defecto | Uso |
|---|---|---|
| `vat_rate` | 0.13 | IVA sobre ventas gravadas |
| `is_large_taxpayer` | false | La empresa aplica percepción del 1 % en CCF |
| `is_withholding_agent` | false | La empresa es agente de retención |
| `withholding_rate` / `perception_rate` | 0.01 | Retención y percepción de IVA |
| `withholding_threshold` | 100.00 | Monto gravado mínimo del CCF para retener o percibir |
| `final_consumer_id_threshold` | 25 000.00 | Total de la FCF desde el que se exige identificar al receptor (RN-VEN-004) |
| `quotation_validity_days` | 15 | Vigencia por defecto de las cotizaciones |
| `allow_sale_below_cost` | false | Venta bajo el costo (Etapa 8) |
| `minimum_margin_percent` | 20 | Alerta de margen en Asignación de precios (RN-PRE-003) |

> El valor por defecto de `final_consumer_id_threshold` debe confirmarse con
> el contador de la empresa y ajustarse en la pantalla si la normativa vigente
> indica otro monto.

```text
GET /api/v1/sales-settings      sales_settings.read
PUT /api/v1/sales-settings      sales_settings.update   (expectedUpdatedAt)
```

`GET /product-prices/catalog` usa `minimum_margin_percent` cuando la consulta
no trae `minimumMarginPercent`.

## `points_of_sale`

Código `PV-000001`, sucursal, nombre, códigos MH de establecimiento y de punto
de venta, y almacén de entrega por defecto.

- Cada código MH tiene 4 caracteres alfanuméricos y se guarda en mayúsculas.
- El par de códigos MH es único por empresa.
- El almacén por defecto debe pertenecer a la sucursal del punto de venta
  (RN-VEN-001).

```text
GET   /api/v1/points-of-sale              (search, branchId, isActive)
GET   /api/v1/points-of-sale/:id
POST  /api/v1/points-of-sale
PUT   /api/v1/points-of-sale/:id
PATCH /api/v1/points-of-sale/:id/status
GET   /api/v1/points-of-sale/:id/sequences
PUT   /api/v1/points-of-sale/:id/sequences/:documentType   { nextNumber?, prefix? }
```

## `document_sequences`

Correlativo por (punto de venta, tipo de documento).

- Al crear un punto de venta se crean los de FCF, CCF, FEX y NR. NC y ND
  quedan modelados para Devoluciones.
- `next_number` solo puede aumentar. Sirve para continuar la numeración de un
  sistema anterior; no puede retroceder porque generaría números duplicados.

Utilitarios para la emisión (Etapa 8), en
`src/modules/sales-config/sales-documents.js`:

- `reserveDocumentNumber(client, companyId, pointOfSaleId, type)` bloquea la
  fila (`SELECT … FOR UPDATE`) e incrementa el correlativo dentro de la
  transacción de emisión. Si la transacción falla, el número no se consume
  (RN-VEN-006).
- `buildControlNumber(type, establecimiento, puntoDeVenta, número)` devuelve
  `DTE-{código}-{est}{pv}-{15 dígitos}` (31 caracteres). Los códigos DTE son:

  | Documento | Código |
  |---|---|
  | FCF | 01 |
  | CCF | 03 |
  | NR | 04 |
  | NC | 05 |
  | ND | 06 |
  | FEX | 11 |

## Permisos

```text
points_of_sale.read | create | update | change_status
sales_settings.read | update
```

| Rol | Permisos |
|---|---|
| OWNER, ADMIN | Todos |
| OPERATOR, READ_ONLY | Solo lectura |
