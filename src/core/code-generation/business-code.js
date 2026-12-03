export const businessCodeEntities = Object.freeze({
  company: 'company',
  branch: 'branch',
  warehouseCategory: 'warehouse_category',
  warehouse: 'warehouse',
  platformRole: 'platform_role',
  companyRole: 'company_role',
  location: 'location',
  supplier: 'supplier',
  brand: 'brand',
  productCategory: 'product_category',
  productUnit: 'product_unit',
  product: 'product',
  purchaseRequest: 'purchase_request',
  expenseType: 'expense_type',
  purchaseQuotation: 'purchase_quotation',
  purchaseOrder: 'purchase_order',
  purchase: 'purchase',
  retaceo: 'retaceo',
  inventoryLot: 'inventory_lot',
  inventoryTransfer: 'inventory_transfer',
  inventoryAdjustment: 'inventory_adjustment',
  employee: 'employee',
  vehicle: 'vehicle',
  customer: 'customer',
  priceList: 'price_list',
  pointOfSale: 'point_of_sale',
  salesQuotation: 'sales_quotation',
  sale: 'sale',
  saleDelivery: 'sale_delivery',
});

const definitions = Object.freeze({
  [businessCodeEntities.company]: { prefix: 'COM', scope: 'platform' },
  [businessCodeEntities.branch]: { prefix: 'BR', scope: 'company' },
  [businessCodeEntities.warehouseCategory]: { prefix: 'WCT', scope: 'company' },
  [businessCodeEntities.warehouse]: { prefix: 'WH', scope: 'company' },
  [businessCodeEntities.platformRole]: { prefix: 'ROL', scope: 'platform' },
  [businessCodeEntities.companyRole]: { prefix: 'CRL', scope: 'company' },
  [businessCodeEntities.location]: { prefix: 'LOC', scope: 'warehouse' },
  [businessCodeEntities.supplier]: { prefix: 'SUP', scope: 'company' },
  [businessCodeEntities.brand]: { prefix: 'MAR', scope: 'company' },
  [businessCodeEntities.productCategory]: { prefix: 'CAT', scope: 'company' },
  [businessCodeEntities.productUnit]: { prefix: 'PUN', scope: 'company' },
  [businessCodeEntities.product]: { prefix: 'PRD', scope: 'company' },
  [businessCodeEntities.purchaseRequest]: { prefix: 'PR', scope: 'company' },
  [businessCodeEntities.expenseType]: { prefix: 'EXT', scope: 'company' },
  [businessCodeEntities.purchaseQuotation]: { prefix: 'COT', scope: 'company' },
  [businessCodeEntities.purchaseOrder]: { prefix: 'OC', scope: 'company' },
  [businessCodeEntities.purchase]: { prefix: 'C', scope: 'company' },
  [businessCodeEntities.retaceo]: { prefix: 'RTC', scope: 'company' },
  [businessCodeEntities.inventoryLot]: { prefix: 'LOT', scope: 'company' },
  [businessCodeEntities.inventoryTransfer]: { prefix: 'TR', scope: 'company' },
  [businessCodeEntities.inventoryAdjustment]: { prefix: 'AJ', scope: 'company' },
  [businessCodeEntities.employee]: { prefix: 'EMP', scope: 'company' },
  [businessCodeEntities.vehicle]: { prefix: 'VEH', scope: 'company' },
  [businessCodeEntities.customer]: { prefix: 'CLI', scope: 'company' },
  [businessCodeEntities.priceList]: { prefix: 'LP', scope: 'company' },
  [businessCodeEntities.pointOfSale]: { prefix: 'PV', scope: 'company' },
  [businessCodeEntities.salesQuotation]: { prefix: 'CV', scope: 'company' },
  [businessCodeEntities.sale]: { prefix: 'V', scope: 'company' },
  [businessCodeEntities.saleDelivery]: { prefix: 'ENT', scope: 'company' },
});

export async function generateBusinessCode(
  client,
  entityType,
  { companyId, warehouseId } = {},
) {
  const definition = definitions[entityType];
  if (!definition)
    throw new TypeError(`Unknown business code entity: ${entityType}`);
  if (definition.scope === 'company' && !companyId) {
    throw new TypeError(`companyId is required for ${entityType} codes.`);
  }
  if (definition.scope === 'warehouse' && !warehouseId) {
    throw new TypeError(`warehouseId is required for ${entityType} codes.`);
  }
  const scopeId = definition.scope === 'company' ? companyId : warehouseId;
  const namespace =
    definition.scope === 'platform' ? entityType : `${entityType}:${scopeId}`;
  const sequence = await client.codeSequence.upsert({
    where: { namespace },
    create: { namespace, nextValue: 2n },
    update: { nextValue: { increment: 1n } },
    select: { nextValue: true },
  });
  const reservedValue = BigInt(sequence.nextValue) - 1n;
  return `${definition.prefix}-${reservedValue.toString().padStart(6, '0')}`;
}

export async function generateBusinessCodes(
  client,
  entityType,
  count,
  scope = {},
) {
  if (!Number.isInteger(count) || count < 1)
    throw new TypeError('count must be a positive integer.');
  const definition = definitions[entityType];
  if (!definition)
    throw new TypeError(`Unknown business code entity: ${entityType}`);
  const { companyId, warehouseId } = scope;
  if (definition.scope === 'company' && !companyId)
    throw new TypeError(`companyId is required for ${entityType} codes.`);
  if (definition.scope === 'warehouse' && !warehouseId)
    throw new TypeError(`warehouseId is required for ${entityType} codes.`);
  const scopeId = definition.scope === 'company' ? companyId : warehouseId;
  const namespace =
    definition.scope === 'platform' ? entityType : `${entityType}:${scopeId}`;
  const sequence = await client.codeSequence.upsert({
    where: { namespace },
    create: { namespace, nextValue: BigInt(count + 1) },
    update: { nextValue: { increment: BigInt(count) } },
    select: { nextValue: true },
  });
  const first = BigInt(sequence.nextValue) - BigInt(count);
  return Array.from(
    { length: count },
    (_, index) =>
      `${definition.prefix}-${(first + BigInt(index)).toString().padStart(6, '0')}`,
  );
}
