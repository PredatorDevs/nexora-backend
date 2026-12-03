# Manual de pruebas — Nexora ERP v1.1 (hasta Ventas)

Recorrido de aceptación de punta a punta. Cada caso indica el resultado esperado; marca ✅ o ❌ y anota el código del documento generado.

## 0. Preparación

1. Aplica las migraciones y regenera el cliente:
   ```
   npx prisma migrate status
   npx prisma migrate deploy
   npx prisma generate
   ```
2. Ejecuta los catálogos base (`npm run prisma:seed`) y, solo en un ambiente de demostración, `npm run prisma:seed:demo`.

El seed demo crea por empresa (DEMO-A, DEMO-B):

| Qué | Detalle |
|---|---|
| Usuarios | Usuarios demo con los roles OWNER, ADMIN, OPERATOR y READ_ONLY. Contraseña: `DEMO_SEED_PASSWORD` o `NexoraDemo#2026`. |
| Estructura | 2 sucursales (M001, S002) y 2 almacenes con 4 ubicaciones cada uno. |
| Proveedores y productos | 2 proveedores y 4 productos `PRD-DEMO-00x`. |
| Personal y flota | Vendedora `EMP-DEMO-1`, conductor `EMP-DEMO-2` con licencia vigente y camión `VEH-DEMO-1` con su ubicación de tránsito. |
| Clientes | «Consumidor final», `CLI-DEMO-1` (gran contribuyente y agente de retención, crédito a 30 días) y `CLI-DEMO-2` (cliente del exterior). |
| Precios y venta | Precios aprobados en la lista «General», puntos de venta `PV-DEMO-1` y `PV-DEMO-2` con correlativos FCF, CCF, FEX y NR, y la configuración de ventas por defecto. |

3. El seed **no crea existencias**. Para tener stock, registra y recibe una compra (Compras → Recepción) y ubica los lotes en el almacén.

## 1. Empleados y vehículos (Etapa 1)

| # | Paso | Esperado |
|---|---|---|
| 1.1 | Crear un empleado con un DUI de dígito verificador inválido | Error de validación |
| 1.2 | Crear un conductor sin fecha de licencia | Error |
| 1.3 | Crear un vehículo | Código `VEH-…` y ubicación de tránsito creada |
| 1.4 | Desactivar un vehículo con mercancía en tránsito | Bloqueado |

## 2. Ubicaciones e inventario (Etapas 2–3)

| # | Paso | Esperado |
|---|---|---|
| 2.1 | Consultar existencias y Kardex | Igual que antes de la v1.1 (sin cambios visibles) |
| 2.2 | Traslado: borrador → autorizar → despachar con vehículo y conductor | 2 movimientos (origen OUT, vehículo IN); aparece en «Mercancía en tránsito» |
| 2.3 | Recibir una parte | Estado «Recibido parcialmente»; vehículo OUT y destino IN |
| 2.4 | Recibir con faltante y luego resolver la discrepancia | Ajuste de salida desde el vehículo; el tránsito queda en 0 |

## 3. Clientes y precios (Etapas 4–5)

| # | Paso | Esperado |
|---|---|---|
| 3.1 | Editar el «Consumidor final» | Solo cambian correo, teléfono, notas y lista; no se puede desactivar |
| 3.2 | Crear un cliente con NRC sin actividad económica | Error (RN-CLI-001) |
| 3.3 | Proponer un precio bajo el margen mínimo | Alerta de margen; queda pendiente de aprobación |
| 3.4 | Aprobar el precio | El precio anterior pasa a «Reemplazado» |

## 4. Configuración de ventas (Etapa 6)

| # | Paso | Esperado |
|---|---|---|
| 4.1 | Crear un punto de venta con un almacén de otra sucursal | Error |
| 4.2 | Ajustar un correlativo hacia atrás | Error (solo puede avanzar) |
| 4.3 | Cambiar el margen mínimo | El catálogo de precios usa el nuevo valor |

## 5. Cotizaciones (Etapa 7)

| # | Paso | Esperado |
|---|---|---|
| 5.1 | Cotizar a `CLI-DEMO-1`: 10 unidades a $20 | CCF sugerido: gravado $200, IVA $26, retenido $2, total $224 |
| 5.2 | Con OPERATOR, cambiar el precio | 403 (requiere «modificar precios») |
| 5.3 | Emitir → aceptar → descargar el PDF | PDF con totales y «DOSCIENTOS VEINTICUATRO 00/100 DÓLARES» |
| 5.4 | Una cotización emitida con vigencia pasada | Al consultar aparece «Vencida» |

## 6. Ventas y entregas (Etapa 8)

| # | Paso | Esperado |
|---|---|---|
| 6.1 | FCF al contado, entrega inmediata, pagando más que el total | Vuelto en pantalla; estado «Entregada»; `DTE-01-M001P001-…`; Kardex «Salida por venta» |
| 6.2 | Venta inmediata sin existencias | Error; el correlativo no se consume |
| 6.3 | CCF al crédito a `CLI-DEMO-1` | Sin pagos; vencimiento a 30 días; retención aplicada |
| 6.4 | Venta programada, entrega parcial y luego total, por despacho | Estados «Entrega parcial» → «Entregada»; vehículo y conductor registrados |
| 6.5 | Cancelar una venta emitida sin entregas | «Cancelada»; DTE invalidado; sin movimientos |
| 6.6 | Anular una venta entregada | Kardex con «Reversión»; existencia y costo promedio restaurados |
| 6.7 | Convertir una cotización aceptada; repetir | Se crea una venta en borrador; el segundo intento falla |
| 6.8 | FCF ≥ umbral al consumidor final sin receptor | Error (RN-VEN-004) |
| 6.9 | Línea bajo el costo promedio con la venta bajo costo desactivada | Error (RN-VEN-013) |
| 6.10 | Concurrencia: emitir la misma venta en dos pestañas | La segunda responde 409 |

## 7. Aislamiento entre empresas y permisos

| # | Paso | Esperado |
|---|---|---|
| 7.1 | Con DEMO-A activa, abrir por URL o API un cliente, precio, cotización, venta o vehículo de DEMO-B | 404 |
| 7.2 | Usar en DEMO-A un `productId` o `customerId` de DEMO-B al cotizar o vender | 404 o error de validación; nunca se mezclan datos |
| 7.3 | READ_ONLY | Consulta todo; sin botones de crear ni de acciones; POST/PATCH responden 403 |
| 7.4 | OPERATOR | No ve costos ni «Anular»; no modifica precios |

La prueba automatizada `tests/unit/isolation/company-isolation.test.js` recorre los repositorios de la v1.1 y verifica que toda consulta a Prisma vaya acotada por `company_id`.

## 8. Frontend servido por el backend

Con `SERVE_FRONTEND=true` y `FRONTEND_DIST_PATH=./public`, abre `/`. Deben cargar el login y la navegación completa, incluido el grupo «Ventas» (Ventas, Cotizaciones de venta, Clientes, Listas de precios, Asignación de precios, Puntos de venta, Configuración de ventas).
