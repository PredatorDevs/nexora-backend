/**
 * Inventario inicial de prueba para una empresa existente (por defecto companyId 1).
 *
 *   node --env-file-if-exists=.env prisma/seed/test-inventory.seed.js [companyId]
 *
 * El inventario solo nace de una compra recibida (lote ligado al detalle de compra), así que
 * por cada almacén activo el seed:
 *   1. crea una orden de compra RECEIVED y una compra VERIFIED (costo directo) con todos los
 *      productos activos, usando los mismos cálculos de línea que la API;
 *   2. da ingreso con el servicio real de inventario (`postReceipt`): lotes, Kardex
 *      PURCHASE_RECEIPT y costo promedio ponderado;
 *   3. registra las viñetas como generadas (sin producir el PDF);
 *   4. ubica cada lote en la primera ubicación activa del almacén con el servicio real
 *      (`assignLocation`), que es donde la venta busca existencias.
 *
 * Idempotente y reanudable por almacén: la compra lleva la factura `SEED-INV-<almacén>`; si ya
 * existe no se duplica, y solo se completan los pasos pendientes (ingreso o ubicación de lotes).
 */
import { Prisma } from '@prisma/client';
import { loadEnvironment } from '../../src/config/environment.js';
import { createPrismaClient } from '../../src/database/prisma.js';
import { businessCodeEntities, generateBusinessCode } from '../../src/core/code-generation/business-code.js';
import { createInventoryRepository } from '../../src/modules/inventory/inventory.repository.js';
import { createInventoryService, requiredLabels } from '../../src/modules/inventory/inventory.service.js';

/** Existencia objetivo por producto y almacén, en unidad de venta (base). */
const targetStock = { main: 500, branch: 200 };
const minimumPurchaseUnits = 5;
const taxRate = 13;

const d = (value) => new Prisma.Decimal(value ?? 0);
const money = (value) => d(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);

/** gross = qty × price; subtotal = gross − descuento; tax = subtotal × tasa; total = subtotal + tax. */
function line(quantity, unitPrice) {
  const grossAmount = money(d(quantity).times(unitPrice));
  const subtotal = grossAmount;
  const taxAmount = money(subtotal.times(taxRate).dividedBy(100));
  return { quantity: d(quantity), unitPrice: money(unitPrice), grossAmount, discountRate: d(0), discountAmount: d(0), subtotal, taxRate: d(taxRate), taxAmount, total: money(subtotal.plus(taxAmount)) };
}

/** Costo unitario en unidad de venta: costo de referencia del precio vigente, o 1.00. */
async function unitCosts(client, companyId, productIds) {
  const prices = await client.productPrice.findMany({
    where: { companyId, productId: { in: productIds }, status: 'APPROVED', validTo: null, referenceCost: { gt: 0 } },
    select: { productId: true, referenceCost: true }, orderBy: { id: 'asc' },
  });
  const costs = new Map(prices.map((item) => [item.productId, d(item.referenceCost)]));
  return (productId) => costs.get(productId) ?? d(1);
}


/** Orden de compra RECEIVED + compra VERIFIED con todas las líneas (una transacción). */
async function createPurchase(client, { companyId, warehouse, supplier, products, costOf, userId, target, invoice }) {
  const now = new Date();
  const lines = products.map((product, index) => {
    const factor = d(product.purchaseToSaleFactor);
    const quantity = Prisma.Decimal.max(minimumPurchaseUnits, d(target).dividedBy(factor).ceil());
    return { lineNumber: index + 1, productId: product.id, productUnitId: product.purchaseUnitId, ...line(quantity, costOf(product.id).times(factor)) };
  });
  const totals = lines.reduce((sum, item) => ({
    subtotal: sum.subtotal.plus(item.subtotal), tax: sum.tax.plus(item.taxAmount), total: sum.total.plus(item.total),
  }), { subtotal: d(0), tax: d(0), total: d(0) });
  const header = { companyId, supplierId: supplier.id, branchId: warehouse.branchId, warehouseId: warehouse.id, currencyCode: 'USD', exchangeRate: d(1), ...totals, discount: d(0) };

  // Las líneas anidadas heredan companyId de la cabecera (FK compuesta).
  const order = await client.purchaseOrder.create({
    data: {
      ...header, code: await generateBusinessCode(client, businessCodeEntities.purchaseOrder, { companyId }),
      createdByUserId: userId, orderDate: now, expectedDate: now, status: 'RECEIVED', additionalExpenses: d(0),
      submittedAt: now, approvedAt: now, approvedByUserId: userId, sentAt: now, sentByUserId: userId,
      notes: 'Orden de compra de inventario inicial (seed de pruebas).',
      details: { create: lines.map(({ lineNumber, productId, productUnitId, ...amounts }) => ({ lineNumber, productId, productUnitId, ...amounts })) },
    },
    select: { id: true, details: { select: { id: true, lineNumber: true } } },
  });
  const orderDetailId = new Map(order.details.map((item) => [item.lineNumber, item.id]));
  return client.purchase.create({
    data: {
      ...header, code: await generateBusinessCode(client, businessCodeEntities.purchase, { companyId }),
      purchaseOrderId: order.id, receivedByUserId: userId, purchaseDate: now, supplierInvoiceNumber: invoice, supplierInvoiceDate: now,
      costingMode: 'DIRECT', status: 'VERIFIED', receivedAt: now, verifiedAt: now, verifiedByUserId: userId,
      notes: 'Inventario inicial (seed de pruebas).',
      details: {
        create: lines.map(({ lineNumber, productId, productUnitId, quantity, ...amounts }) => ({
          lineNumber, productId, productUnitId, purchaseOrderDetailId: orderDetailId.get(lineNumber),
          quantityOrdered: quantity, quantityReceived: quantity, ...amounts,
        })),
      },
    },
    select: { id: true },
  });
}

const purchaseInvoice = (warehouse) => `SEED-INV-${warehouse.code}`;

/**
 * Crea la compra si falta, le da ingreso si aún no tiene lotes y ubica los lotes pendientes.
 * Cada paso es su propia transacción corta, así que una ejecución interrumpida se reanuda.
 */
async function seedWarehouse(client, options) {
  const { companyId, warehouse, supplier, userId, inventory, transaction, log } = options;
  const invoice = purchaseInvoice(warehouse);
  const location = await client.location.findFirst({ where: { companyId, warehouseId: warehouse.id, isActive: true }, orderBy: { code: 'asc' }, select: { id: true, code: true } });
  if (!location) return { warehouse: warehouse.code, skipped: 'no active location' };

  const find = () => client.purchase.findFirst({
    where: { companyId, supplierId: supplier.id, supplierInvoiceNumber: invoice },
    select: { id: true, code: true, updatedAt: true, purchaseOrder: { select: { code: true } }, details: { select: { inventoryLot: { select: { id: true } } } } },
  });
  let purchase = await find();
  if (!purchase) {
    log(`${warehouse.code}: creating purchase order and purchase…`);
    await transaction((tx) => createPurchase(tx, { ...options, invoice }));
    purchase = await find();
  }
  if (purchase.details.every((detail) => !detail.inventoryLot)) {
    log(`${warehouse.code}: posting ${purchase.code} to inventory…`);
    await inventory.postReceipt(companyId, purchase.id, { expectedUpdatedAt: purchase.updatedAt.toISOString() }, { actorUserId: userId });
  }

  const lots = await client.inventoryLot.findMany({
    where: { companyId, purchaseDetail: { purchaseId: purchase.id } }, orderBy: { id: 'asc' },
    select: { id: true, stockQuantity: true, locationDetails: { select: { quantity: true } } },
  });
  let placed = 0;
  for (const lot of lots) {
    const pending = d(lot.stockQuantity).minus(lot.locationDetails.reduce((sum, item) => sum.plus(item.quantity), d(0)));
    if (pending.lessThanOrEqualTo(0)) continue;
    // Viñetas registradas como generadas (sin PDF): requisito para ubicar el lote.
    const missing = requiredLabels(lot) - await inventory.generatedLabels(companyId, lot.id);
    if (missing > 0) await client.inventoryLabelPrint.create({ data: { companyId, inventoryLotId: lot.id, quantityPrinted: missing, printedByUserId: userId } });
    await inventory.assignLocation(companyId, lot.id, { locationId: location.id, quantity: pending.toString() }, { actorUserId: userId });
    placed += 1;
    if (placed % 5 === 0) log(`${warehouse.code}: ${placed} lots placed…`);
  }
  return { warehouse: warehouse.code, location: location.code, purchaseOrder: purchase.purchaseOrder.code, purchase: purchase.code, lots: lots.length, placedNow: placed };
}

/**
 * @param client   cliente Prisma (o una transacción, junto con `transaction: (fn) => fn(tx)`).
 * @param options  `transaction` ejecuta un paso en una transacción; `productIds` limita los
 *                 productos (pruebas); `log` recibe el progreso.
 */
export async function seedTestInventory(client, companyId, {
  transaction = (fn) => client.$transaction(fn, { timeout: 120000, maxWait: 20000 }),
  productIds, log = () => {},
} = {}) {
  const company = await client.company.findUnique({ where: { id: companyId }, select: { legalName: true } });
  if (!company) throw new Error(`Company ${companyId} does not exist.`);
  const member = await client.companyMembership.findFirst({ where: { companyId, status: 'ACTIVE' }, orderBy: { id: 'asc' }, select: { userId: true } });
  if (!member) throw new Error('The company has no active member to register the purchase.');
  const supplier = await client.supplier.findFirst({ where: { companyId, isActive: true }, orderBy: { id: 'asc' }, select: { id: true, name: true } });
  if (!supplier) throw new Error('The company has no active supplier; run the demo seed or create one first.');
  const warehouses = await client.warehouse.findMany({ where: { companyId, isActive: true }, orderBy: { id: 'asc' }, select: { id: true, code: true, branchId: true } });
  const products = await client.product.findMany({
    where: { companyId, isActive: true, ...(productIds ? { id: { in: productIds } } : {}), purchaseUnit: { isActive: true, type: 'PURCHASE' }, saleUnit: { isActive: true, type: 'SALE' } },
    orderBy: { id: 'asc' }, select: { id: true, purchaseUnitId: true, purchaseToSaleFactor: true },
  });
  if (!products.length) throw new Error('The company has no active products.');
  const costOf = await unitCosts(client, companyId, products.map((item) => item.id));
  const repository = createInventoryRepository(client);
  const inventory = {
    ...createInventoryService({ repository, runInTransaction: transaction }),
    generatedLabels: (id, lotId) => repository.sumGeneratedLabels(id, lotId),
  };

  const results = [];
  for (const [index, warehouse] of warehouses.entries())
    results.push(await seedWarehouse(client, {
      companyId, warehouse, supplier, products, costOf, userId: member.userId, inventory, transaction, log,
      target: index === 0 ? targetStock.main : targetStock.branch,
    }));
  return { company: company.legalName, supplier: supplier.name, products: products.length, warehouses: results };
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('prisma/seed/test-inventory.seed.js')) {
  const environment = loadEnvironment();
  const prisma = createPrismaClient({ databaseUrl: environment.databaseUrl });
  const companyId = Number(process.argv[2] ?? 1);
  try {
    const summary = await seedTestInventory(prisma, companyId, { log: (message) => process.stdout.write(`${message}\n`) });
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}
