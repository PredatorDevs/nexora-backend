import {
  flattenLocation, inventoryLocationSelect, warehouseInventoryLocationId, withInventoryLocation,
} from '../inventory/inventory-locations.js';

/** Estados en los que un traslado ocupa vehículo y conductor (ERS v1.1 §6.9.20). */
export const activeTransferStatuses = Object.freeze([
  'AUTHORIZED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'WITH_DISCREPANCY',
]);
/** Estados con mercancía potencialmente en el vehículo. */
export const transitStatuses = Object.freeze(['IN_TRANSIT', 'PARTIALLY_RECEIVED', 'WITH_DISCREPANCY']);

const user = { id: true, displayName: true };
const warehouse = { select: { id: true, code: true, name: true, branch: { select: { id: true, code: true, name: true } } } };
const vehicleSelect = {
  id: true, code: true, plate: true, brand: true, model: true, isActive: true,
  vehicleLocation: { select: { id: true, warehouseId: true, inventoryLocation: { select: { id: true, isActive: true } } } },
};
const driverSelect = {
  id: true, code: true, firstNames: true, lastNames: true, isActive: true,
  isDriver: true, driverLicenseNumber: true, driverLicenseExpiresAt: true,
};
const include = {
  sourceWarehouse: warehouse,
  destinationWarehouse: warehouse,
  vehicle: { select: vehicleSelect },
  driver: { select: driverSelect },
  createdBy: { select: user }, authorizedBy: { select: user }, dispatchedBy: { select: user },
  receivedBy: { select: user }, discrepancyBy: { select: user }, resolvedBy: { select: user },
  cancelledBy: { select: user },
  details: { orderBy: { lineNumber: 'asc' }, include: {
    inventoryLot: { select: { id: true, code: true, productId: true, unitCost: true, stockUnit: { select: { code: true, name: true } }, product: { select: { internalCode: true, name: true } } } },
    sourceLocation: { select: { id: true, code: true, warehouseId: true } },
    destinationLocation: { select: { id: true, code: true, warehouseId: true } },
  } },
};

export function createInventoryTransfersRepository(prisma) {
  return {
    async list(companyId, query) {
      const where = {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.transferType ? { transferType: query.transferType } : {}),
        ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
        ...(query.sourceWarehouseId ? { sourceWarehouseId: query.sourceWarehouseId } : {}),
        ...(query.destinationWarehouseId ? { destinationWarehouseId: query.destinationWarehouseId } : {}),
        ...(query.search ? { OR: [
          { code: { contains: query.search } },
          { sourceWarehouse: { name: { contains: query.search } } },
          { destinationWarehouse: { name: { contains: query.search } } },
          { vehicle: { plate: { contains: query.search } } },
        ] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.inventoryTransfer.findMany({ where, include, skip: (query.page - 1) * query.pageSize, take: query.pageSize, orderBy: { [query.sortBy]: query.sortOrder } }),
        prisma.inventoryTransfer.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.inventoryTransfer.findFirst({ where: { id, companyId }, include });
    },
    /** Bloquea la cabecera para serializar transiciones concurrentes. */
    async lock(companyId, id, client = prisma) {
      await client.$queryRaw`SELECT id FROM inventory_transfers WHERE id = ${id} AND company_id = ${companyId} FOR UPDATE`;
      return this.find(companyId, id, client);
    },
    findWarehouse(companyId, id, client = prisma) {
      return client.warehouse.findFirst({ where: { id, companyId, isActive: true }, select: { id: true } });
    },
    findVehicle(companyId, id, client = prisma) {
      return client.vehicle.findFirst({ where: { id, companyId }, select: vehicleSelect });
    },
    findDriver(companyId, id, client = prisma) {
      return client.employee.findFirst({ where: { id, companyId }, select: driverSelect });
    },
    /** Traslados activos que ya ocupan el vehículo o el conductor (excluye el propio). */
    findOverlapping(companyId, { vehicleId, driverEmployeeId }, excludeId, client = prisma) {
      return client.inventoryTransfer.findMany({
        where: {
          companyId,
          status: { in: [...activeTransferStatuses] },
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
          OR: [
            ...(vehicleId ? [{ vehicleId }] : []),
            ...(driverEmployeeId ? [{ driverEmployeeId }] : []),
          ],
        },
        select: { id: true, code: true, vehicleId: true, driverEmployeeId: true },
      });
    },
    async findLocationBalance(companyId, lotId, locationId, client = prisma) {
      const balance = await client.inventoryLocationDetail.findFirst({
        where: { companyId, inventoryLotId: lotId, inventoryLocation: { locationId } },
        include: {
          inventoryLot: { select: { id: true, unitCost: true, status: true, productId: true } },
          inventoryLocation: inventoryLocationSelect({ id: true, warehouseId: true, isActive: true }),
        },
      });
      return flattenLocation(balance);
    },
    findLocation(companyId, id, client = prisma) {
      return client.location.findFirst({ where: { id, companyId, isActive: true }, select: { id: true, warehouseId: true } });
    },
    async create(data, client = prisma) {
      const { details, ...header } = data;
      const created = await client.inventoryTransfer.create({ data: header, select: { id: true } });
      await client.inventoryTransferDetail.createMany({ data: details.map((item) => ({ ...item, inventoryTransferId: created.id })) });
      return this.find(header.companyId, created.id, client);
    },
    transition(companyId, id, expectedUpdatedAt, from, data, client = prisma) {
      return client.inventoryTransfer.updateMany({ where: { id, companyId, updatedAt: expectedUpdatedAt, status: { in: from } }, data });
    },
    updateDetail(companyId, id, data, client = prisma) {
      return client.inventoryTransferDetail.updateMany({ where: { id, companyId }, data });
    },
    /** Saldos por ubicación física de almacén. */
    async decrementBalance(companyId, lotId, locationId, amount, client = prisma) {
      const inventoryLocationId = await warehouseInventoryLocationId(client, companyId, locationId);
      return this.decrementAt(companyId, lotId, inventoryLocationId, amount, client);
    },
    async incrementBalance(companyId, lotId, locationId, amount, client = prisma) {
      const inventoryLocationId = await warehouseInventoryLocationId(client, companyId, locationId);
      return this.incrementAt(companyId, lotId, inventoryLocationId, amount, client);
    },
    /** Saldos por ubicación de inventario (se usa para la ubicación del vehículo). */
    decrementAt(companyId, lotId, inventoryLocationId, amount, client = prisma) {
      return client.inventoryLocationDetail.updateMany({
        where: { companyId, inventoryLotId: lotId, inventoryLocationId, quantity: { gte: amount } },
        data: { quantity: { decrement: amount } },
      });
    },
    incrementAt(companyId, lotId, inventoryLocationId, amount, client = prisma) {
      return client.inventoryLocationDetail.upsert({
        where: { companyId_inventoryLotId_inventoryLocationId: { companyId, inventoryLotId: lotId, inventoryLocationId } },
        create: { companyId, inventoryLotId: lotId, inventoryLocationId, quantity: amount },
        update: { quantity: { increment: amount } },
      });
    },
    async createMovement(data, client = prisma) {
      return client.inventoryMovement.create({ data: await withInventoryLocation(client, data) });
    },
    async lockCostAverage(companyId, productId, client = prisma) {
      await client.inventoryCostAverage.upsert({ where: { companyId_productId: { companyId, productId } }, create: { companyId, productId }, update: {} });
      const rows = await client.$queryRaw`SELECT quantity_on_hand AS quantityOnHand, inventory_value AS inventoryValue, average_unit_cost AS averageUnitCost FROM inventory_cost_averages WHERE company_id = ${companyId} AND product_id = ${productId} FOR UPDATE`;
      return rows[0];
    },
    updateCostAverage(companyId, productId, data, client = prisma) {
      return client.inventoryCostAverage.update({ where: { companyId_productId: { companyId, productId } }, data });
    },
    /** Líneas de traslados con mercancía en vehículo (ERS v1.1 §6.9.22). */
    listTransit(companyId, { vehicleId } = {}, client = prisma) {
      return client.inventoryTransferDetail.findMany({
        where: {
          companyId,
          inventoryTransfer: {
            status: { in: [...transitStatuses] },
            vehicleId: vehicleId ?? { not: null },
          },
        },
        orderBy: [{ inventoryTransferId: 'asc' }, { lineNumber: 'asc' }],
        include: {
          inventoryLot: { select: { id: true, code: true, stockUnit: { select: { code: true } }, product: { select: { id: true, internalCode: true, name: true } } } },
          inventoryTransfer: { select: {
            id: true, code: true, status: true, dispatchedAt: true,
            sourceWarehouse: { select: { id: true, code: true, name: true } },
            destinationWarehouse: { select: { id: true, code: true, name: true } },
            vehicle: { select: { id: true, code: true, plate: true } },
            driver: { select: { id: true, code: true, firstNames: true, lastNames: true } },
          } },
        },
      });
    },
  };
}
