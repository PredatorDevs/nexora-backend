import { Prisma } from '@prisma/client';

const user = { select: { id: true, displayName: true } };
export const customerFiscalSelect = {
  id: true, code: true, legalName: true, commercialName: true, isActive: true, isFinalConsumer: true,
  documentType: true, documentNumber: true, nrc: true, taxpayerType: true, economicActivityId: true,
  isWithholdingAgent: true, isVatExempt: true, addressLine: true, email: true, phone: true, priceListId: true,
  defaultPaymentCondition: true, creditDays: true,
  country: { select: { id: true, name: true, abbreviation: true } },
  department: { select: { name: true } }, municipality: { select: { name: true } }, district: { select: { name: true } },
  economicActivity: { select: { code: true, name: true } },
};
const include = {
  branch: { select: { id: true, code: true, name: true } },
  pointOfSale: { select: { id: true, code: true, name: true, mhEstablishmentCode: true, mhPointOfSaleCode: true, defaultWarehouseId: true } },
  customer: { select: customerFiscalSelect },
  salesQuotation: { select: { id: true, code: true } },
  priceList: { select: { id: true, code: true, name: true } },
  seller: { select: { id: true, code: true, firstNames: true, lastNames: true } },
  createdBy: user, confirmedBy: user, cancelledBy: user, voidedBy: user,
  details: {
    orderBy: { lineNumber: 'asc' },
    include: {
      product: { select: { id: true, internalCode: true, name: true } },
      saleUnit: { select: { id: true, code: true, name: true } },
    },
  },
  payments: { orderBy: { id: 'asc' }, include: { receivedBy: user } },
  deliveries: {
    orderBy: { id: 'asc' },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      vehicle: { select: { id: true, code: true, plate: true } },
      driver: { select: { id: true, code: true, firstNames: true, lastNames: true } },
      createdBy: user,
      details: {
        include: {
          inventoryLot: { select: { id: true, code: true } },
          inventoryLocation: { select: { id: true, location: { select: { id: true, code: true } } } },
        },
      },
    },
  },
};
const listInclude = {
  branch: include.branch,
  pointOfSale: { select: { id: true, code: true, name: true } },
  customer: { select: { id: true, code: true, legalName: true } },
  createdBy: user,
};

export function createSalesRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, status, customerId, branchId, pointOfSaleId, documentType, pendingDelivery, dateFrom, dateTo, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(status ? { status } : {}),
        ...(pendingDelivery ? { status: { in: ['CONFIRMED', 'PARTIALLY_DELIVERED'] } } : {}),
        ...(customerId ? { customerId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(pointOfSaleId ? { pointOfSaleId } : {}),
        ...(documentType ? { documentType } : {}),
        ...(dateFrom || dateTo ? { createdAt: { ...(dateFrom ? { gte: new Date(`${dateFrom}T00:00:00-06:00`) } : {}), ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999-06:00`) } : {}) } } : {}),
        ...(search ? { OR: [{ code: { contains: search } }, { dteControlNumber: { contains: search } }, { customer: { legalName: { contains: search } } }] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.sale.findMany({ where, include: listInclude, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortOrder } }),
        prisma.sale.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.sale.findFirst({ where: { id, companyId }, include });
    },
    async lock(companyId, id, client = prisma) {
      await client.$queryRaw`SELECT id FROM sales WHERE id = ${id} AND company_id = ${companyId} FOR UPDATE`;
      return this.find(companyId, id, client);
    },
    findCustomer(companyId, id, client = prisma) {
      return client.customer.findFirst({ where: { id, companyId }, select: customerFiscalSelect });
    },
    findPointOfSale(companyId, id, client = prisma) {
      return client.pointOfSale.findFirst({
        where: { id, companyId },
        select: { id: true, branchId: true, isActive: true, mhEstablishmentCode: true, mhPointOfSaleCode: true, defaultWarehouseId: true, branch: { select: { isActive: true } } },
      });
    },
    findPriceList(companyId, id, client = prisma) {
      return client.priceList.findFirst({ where: { id, companyId }, select: { id: true, isActive: true } });
    },
    findDefaultPriceList(companyId, client = prisma) {
      return client.priceList.findFirst({ where: { companyId, isDefault: true, isActive: true }, select: { id: true, isActive: true } });
    },
    findSeller(companyId, id, client = prisma) {
      return client.employee.findFirst({ where: { id, companyId }, select: { id: true, isActive: true } });
    },
    findDriver(companyId, id, client = prisma) {
      return client.employee.findFirst({ where: { id, companyId }, select: { id: true, code: true, isActive: true, isDriver: true, driverLicenseExpiresAt: true } });
    },
    findVehicle(companyId, id, client = prisma) {
      return client.vehicle.findFirst({ where: { id, companyId }, select: { id: true, code: true, isActive: true } });
    },
    findWarehouse(companyId, id, client = prisma) {
      return client.warehouse.findFirst({ where: { id, companyId }, select: { id: true, branchId: true, isActive: true } });
    },
    findProducts(companyId, ids, client = prisma) {
      return client.product.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, internalCode: true, name: true, isActive: true, saleUnitId: true } });
    },
    async averageCosts(companyId, productIds, client = prisma) {
      const rows = await client.inventoryCostAverage.findMany({ where: { companyId, productId: { in: productIds } }, select: { productId: true, averageUnitCost: true } });
      return new Map(rows.map((row) => [row.productId, row.averageUnitCost]));
    },
    findCompany(companyId, client = prisma) {
      return client.company.findUnique({
        where: { id: companyId },
        select: { legalName: true, commercialName: true, nit: true, nrc: true, addressLine: true, phone: true, email: true, timezone: true, locale: true },
      });
    },
    async create(data, details, client = prisma) {
      const created = await client.sale.create({ data, select: { id: true } });
      await client.saleDetail.createMany({ data: details.map((item) => ({ ...item, companyId: data.companyId, saleId: created.id })) });
      return this.find(data.companyId, created.id, client);
    },
    async update(companyId, id, expectedUpdatedAt, data, details, client = prisma) {
      const result = await client.sale.updateMany({ where: { id, companyId, status: 'DRAFT', updatedAt: expectedUpdatedAt }, data });
      if (result.count !== 1) return null;
      await client.saleDetail.deleteMany({ where: { companyId, saleId: id } });
      await client.saleDetail.createMany({ data: details.map((item) => ({ ...item, companyId, saleId: id })) });
      return this.find(companyId, id, client);
    },
    updateSale(companyId, id, data, client = prisma) {
      return client.sale.update({ where: { id_companyId: { id, companyId } }, data });
    },
    createPayments(rows, client = prisma) {
      return rows.length ? client.salePayment.createMany({ data: rows }) : null;
    },
    updateDetail(companyId, id, data, client = prisma) {
      return client.saleDetail.update({ where: { id_companyId: { id, companyId } }, data });
    },
    /** Cotización de origen: marca la conversión una sola vez (RN-VEN-014). */
    markQuotationConverted(companyId, quotationId, saleId, from, client = prisma) {
      return client.salesQuotation.updateMany({ where: { id: quotationId, companyId, status: { in: from }, saleId: null }, data: { status: 'CONVERTED', saleId } });
    },

    // ---- Inventario (RN-VEN-007/008) ----
    /** Saldos disponibles de un producto en las ubicaciones de almacén, FIFO por recepción, con bloqueo. */
    lockAvailableBalances(companyId, warehouseId, productId, client = prisma) {
      return client.$queryRaw`
        SELECT d.id AS balanceId, d.inventory_lot_id AS inventoryLotId, d.inventory_location_id AS inventoryLocationId,
               d.quantity AS quantity, loc.id AS locationId, lot.unit_cost AS lotUnitCost
        FROM inventory_location_details d
        INNER JOIN inventory_lots lot ON lot.id = d.inventory_lot_id AND lot.company_id = d.company_id
        INNER JOIN inventory_locations il ON il.id = d.inventory_location_id AND il.company_id = d.company_id
        INNER JOIN locations loc ON loc.id = il.location_id AND loc.company_id = d.company_id
        WHERE d.company_id = ${companyId} AND loc.warehouse_id = ${warehouseId} AND lot.product_id = ${productId}
          AND lot.status = 'AVAILABLE' AND il.location_type = 'WAREHOUSE' AND d.quantity > 0
        ORDER BY lot.received_at ASC, lot.id ASC, d.id ASC
        FOR UPDATE`;
    },
    decrementBalance(companyId, balanceId, amount, client = prisma) {
      return client.inventoryLocationDetail.updateMany({
        where: { id: balanceId, companyId, quantity: { gte: amount } },
        data: { quantity: { decrement: amount } },
      });
    },
    incrementBalance(companyId, inventoryLotId, inventoryLocationId, amount, client = prisma) {
      return client.inventoryLocationDetail.upsert({
        where: { companyId_inventoryLotId_inventoryLocationId: { companyId, inventoryLotId, inventoryLocationId } },
        create: { companyId, inventoryLotId, inventoryLocationId, quantity: amount },
        update: { quantity: { increment: amount } },
      });
    },
    async lockCostAverage(companyId, productId, client = prisma) {
      await client.inventoryCostAverage.upsert({ where: { companyId_productId: { companyId, productId } }, create: { companyId, productId }, update: {} });
      const rows = await client.$queryRaw`SELECT quantity_on_hand AS quantityOnHand, inventory_value AS inventoryValue, average_unit_cost AS averageUnitCost FROM inventory_cost_averages WHERE company_id = ${companyId} AND product_id = ${productId} FOR UPDATE`;
      return rows[0];
    },
    updateCostAverage(companyId, productId, data, client = prisma) {
      return client.inventoryCostAverage.update({ where: { companyId_productId: { companyId, productId } }, data });
    },
    createMovement(data, client = prisma) {
      return client.inventoryMovement.create({ data, select: { id: true } });
    },
    async createDelivery(data, details, client = prisma) {
      const created = await client.saleDelivery.create({ data, select: { id: true } });
      await client.saleDeliveryDetail.createMany({ data: details.map((item) => ({ ...item, companyId: data.companyId, saleDeliveryId: created.id })) });
      return created;
    },
    activeDeliveries(companyId, saleId, client = prisma) {
      return client.saleDelivery.findMany({
        where: { companyId, saleId, status: 'CONFIRMED' },
        include: { details: { include: { inventoryLot: { select: { productId: true } } } } },
      });
    },
    markDeliveryReversed(companyId, id, client = prisma) {
      return client.saleDelivery.update({ where: { id_companyId: { id, companyId } }, data: { status: 'REVERSED', reversedAt: new Date() } });
    },
  };
}

export const decimal = (value) => new Prisma.Decimal(value ?? 0);
