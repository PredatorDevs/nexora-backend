# Clientes — ERS v1.1 §6.11

## Modelo

`customers` (código `CLI-000001` por empresa) guarda los datos que exige la
normativa salvadoreña para emitir Factura de Consumidor Final (FCF),
Comprobante de Crédito Fiscal (CCF) y Factura de Exportación (FEX): tipo de
persona, nombre o razón social, nombre comercial, documento (NIT, DUI,
pasaporte, carné de residente u otro), NRC, tipo de contribuyente, actividad
económica, agente de retención, exención de IVA, dirección, correo, teléfono y
condiciones de crédito. `customer_contacts` guarda los contactos, con un solo
contacto principal activo.

Únicos por empresa: código, `(document_type, document_number)` y NRC.

`price_list_id` (lista de precios por defecto) se añade en la Etapa 5, cuando
exista el módulo de precios.

## Reglas

- **RN-CLI-001** Un cliente con NRC debe tener tipo de contribuyente distinto
  de `NONE`, actividad económica y dirección completa. A la inversa, un
  contribuyente (`SMALL`, `MEDIUM`, `LARGE`) exige NRC. Solo los clientes con
  NRC reciben CCF. El NRC solo aplica a clientes de El Salvador.
- **RN-CLI-002** Formatos (se aceptan sin guiones y se normalizan):
  - DUI `########-#`, con dígito verificador.
  - NIT `####-######-###-#` (14 dígitos). Una persona natural puede usar su DUI
    homologado como NIT.
  - NRC `######-#`, de longitud variable.

  Del NIT y del NRC se valida solo el formato.
- **RN-CLI-003** Cada empresa tiene un cliente genérico «Consumidor final» sin
  documento (`is_final_consumer`):
  - la migración lo creó para las empresas existentes;
  - se crea al dar de alta una empresa, y también desde los seeds.

  No se desactiva, no admite contactos y solo permite editar correo, teléfono
  y observaciones. `GET /customers/final-consumer` lo devuelve.
- **RN-CLI-004** Los clientes no se eliminan, se desactivan. Validar que un
  cliente inactivo no pueda usarse corresponde a cotizaciones y ventas (Etapas 7
  y 8).
- **RN-CLI-005** El snapshot fiscal en cada documento de venta se implementa en
  la Etapa 8.
- **Dirección:**
  - En El Salvador se exige la jerarquía completa departamento → municipio →
    distrito, salvo para el consumidor final.
  - Del exterior se exige la dirección y no se usan catálogos SV.
- **Otros:**
  - Exento de IVA exige la referencia legal de la exención.
  - Crédito exige días de crédito; contado fija los días en 0.

## API

```text
GET   /api/v1/customers                (search, isActive, hasNrc, taxpayerType, countryId)
GET   /api/v1/customers/final-consumer
GET   /api/v1/customers/:customerId
POST  /api/v1/customers
PUT   /api/v1/customers/:customerId
PATCH /api/v1/customers/:customerId/status
GET   /api/v1/customers/:customerId/contacts
GET   /api/v1/customers/:customerId/contacts/:contactId
POST  /api/v1/customers/:customerId/contacts
PUT   /api/v1/customers/:customerId/contacts/:contactId
PATCH /api/v1/customers/:customerId/contacts/:contactId/status
PATCH /api/v1/customers/:customerId/contacts/:contactId/primary
```

Las modificaciones exigen `expectedUpdatedAt` y se registran en la bitácora de
cambios y en la auditoría (`CUSTOMER.*`, `CUSTOMER_CONTACT.*`).

## Permisos

```text
customers.read | create | update | change_status
customer_contacts.read | create | update | change_status
```

Fijar el contacto principal usa `customer_contacts.update`. Los permisos se
asignan así:

| Rol | Permisos |
|---|---|
| OWNER, ADMIN | Todos |
| OPERATOR | Lectura, creación y actualización |
| READ_ONLY | Solo lectura |
