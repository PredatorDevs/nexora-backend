# Cotizaciones de venta (ERS v1.1 §6.13, Etapa 7)

Migración: `20261209000000_sales_quotations`. Módulos: `src/modules/sales-quotations` y `src/modules/sales-shared`.

## Modelo

- `sales_quotations`: código `CV-000001` por empresa; cliente, sucursal, lista de precios, vendedor (empleado, opcional);
  fecha y vigencia (`DATE`), documento previsto (`FCF`, `CCF` o `FEX`), condición de pago, días de crédito,
  tasa de IVA congelada y totales: subtotal, descuentos, gravado, exento, no sujeto, IVA, IVA retenido, IVA percibido y total.
  `sale_id` queda sin FK hasta la Etapa 8.
- `sales_quotation_details`: producto, unidad de venta, cantidad, precio unitario sin IVA, precio de lista y mínimo de referencia,
  `price_overridden`, descuento %, clasificación (`TAXED`, `EXEMPT`, `NON_SUBJECT`), subtotal, IVA y total de línea.

## Estados

`DRAFT → ISSUED → ACCEPTED`, `ISSUED/ACCEPTED → REJECTED` (motivo), `DRAFT/ISSUED/ACCEPTED → CANCELLED` (motivo).
`ISSUED/ACCEPTED → EXPIRED` ocurre automáticamente al listar o consultar, cuando `valid_until` ya pasó según la fecha de El Salvador (RN-VEN-015).
`CONVERTED` se asigna al convertir la cotización en venta (Etapa 8, ver `docs/sales.md`). Solo los borradores se editan; todas las transiciones usan `expectedUpdatedAt`.

## Reglas

- No se permiten clientes inactivos (RN-CLI-004), ni sucursales o productos inactivos.
- Lista de precios: la indicada, si no la del cliente, si no la predeterminada de la empresa.
- Documento sugerido: `FEX` para clientes del exterior, `CCF` con NRC y `FCF` en los demás casos. Un CCF exige NRC, tipo de contribuyente, actividad y dirección (RN-VEN-002).
- Precio (RN-VEN-012): sin `unitPrice` se usa el precio aprobado vigente de la lista. Hace falta `sales.override_price` para:
  - un precio manual;
  - un producto sin precio aprobado (si no hay precio, error 400 `NO_APPROVED_PRICE`);
  - un neto con descuento por debajo del mínimo.

  Sin el permiso, la respuesta es 403 `PRICE_OVERRIDE_REQUIRED`. No existe un "descuento máximo" configurable, así que el mínimo de la lista hace ese papel.
- Clasificación por defecto: exento si el cliente está exento de IVA; si no, gravado.
- Cálculo (`sales-calculator.js`):
  - Los montos de línea se calculan con 6 decimales y los totales se redondean a 2.
  - La FEX lleva IVA 0 %.
  - Retención 1 % (CCF): el cliente es agente de retención, la empresa no es gran contribuyente y el gravado es mayor o igual al umbral.
  - Percepción 1 % (CCF): la empresa es gran contribuyente y el cliente no lo es.
- La vigencia por defecto es la fecha más `quotation_validity_days` (configuración de ventas).
- Las existencias por sucursal en el buscador de productos son informativas: no hay reservas.

## API (`/api/v1/sales-quotations`)

| Método | Ruta | Permiso |
|---|---|---|
| GET | `/`, `/:id`, `/:id/pdf`, `/product-options` | `sales_quotations.read` |
| POST | `/` | `sales_quotations.create` |
| PATCH | `/:id` | `sales_quotations.update` |
| POST | `/:id/issue`, `/:id/accept`, `/:id/reject`, `/:id/cancel` | `sales_quotations.issue`, `.accept`, `.reject`, `.cancel` |

`sales_quotations.convert` habilita `POST /api/v1/sales/from-quotation/:id`. Las plantillas OPERADOR reciben todos los permisos de cotización excepto `sales.override_price`; SOLO LECTURA recibe `read`.

El PDF (pdfmake) incluye el desglose fiscal y el monto en letras ("CIENTO VEINTITRÉS 45/100 DÓLARES").
