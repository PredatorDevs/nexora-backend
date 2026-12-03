import { activeTransferStatuses } from '../inventory-transfers/inventory-transfers.repository.js';

const select = {
  id: true, companyId: true, code: true, plate: true, brand: true, model: true, year: true,
  vehicleType: true, capacityKg: true, responsibleEmployeeId: true, baseWarehouseId: true,
  isActive: true, createdAt: true, updatedAt: true,
  responsibleEmployee: { select: { id: true, code: true, firstNames: true, lastNames: true, isActive: true } },
  baseWarehouse: { select: { id: true, code: true, name: true, isActive: true } },
  vehicleLocation: { select: {
    id: true, warehouseId: true, isActive: true,
    inventoryLocation: { select: { id: true, locationType: true, isActive: true } },
  } },
};

export function createVehiclesRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, baseWarehouseId, vehicleType, isActive, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(baseWarehouseId ? { baseWarehouseId } : {}),
        ...(vehicleType ? { vehicleType } : {}),
        ...(isActive === undefined ? {} : { isActive }),
        ...(search ? { OR: [
          { code: { contains: search } }, { plate: { contains: search } },
          { brand: { contains: search } }, { model: { contains: search } },
        ] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.vehicle.findMany({ where, select, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortOrder } }),
        prisma.vehicle.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.vehicle.findFirst({ where: { id, companyId }, select });
    },
    findWarehouse(companyId, id, client = prisma) {
      return client.warehouse.findFirst({ where: { id, companyId }, select: { id: true, isActive: true } });
    },
    findEmployee(companyId, id, client = prisma) {
      return client.employee.findFirst({ where: { id, companyId }, select: { id: true, code: true, isActive: true } });
    },
    findByPlate(companyId, plate, excludeId, client = prisma) {
      return client.vehicle.findFirst({
        where: { companyId, plate, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
        select: { id: true, code: true },
      });
    },
    /**
     * Uso activo que impide desactivar el vehículo o cambiar su base (ERS v1.1 §6.10.3).
     * Las entregas de ventas se suman en la Etapa 8.
     */
    async countActiveUsage(companyId, vehicleId, client = prisma) {
      const [inTransitStock, activeTransfers] = await Promise.all([
        client.inventoryLocationDetail.count({
          where: { companyId, quantity: { gt: 0 }, inventoryLocation: { vehicleLocation: { vehicleId } } },
        }),
        client.inventoryTransfer.count({
          where: { companyId, vehicleId, status: { in: [...activeTransferStatuses] } },
        }),
      ]);
      return { inTransitStock, activeTransfers, activeDeliveries: 0 };
    },
    async create(companyId, data, client = prisma) {
      const vehicle = await client.vehicle.create({ data: { companyId, ...data }, select: { id: true } });
      const vehicleLocation = await client.vehicleLocation.create({
        data: { companyId, vehicleId: vehicle.id, warehouseId: data.baseWarehouseId },
        select: { id: true },
      });
      await client.inventoryLocation.create({
        data: { companyId, locationType: 'VEHICLE', vehicleLocationId: vehicleLocation.id },
      });
      return this.find(companyId, vehicle.id, client);
    },
    async update(companyId, id, expectedUpdatedAt, data, client = prisma) {
      const result = await client.vehicle.updateMany({ where: { id, companyId, updatedAt: expectedUpdatedAt }, data });
      if (result.count !== 1) return null;
      const locationChanges = {
        ...(data.baseWarehouseId ? { warehouseId: data.baseWarehouseId } : {}),
        ...(data.isActive === undefined ? {} : { isActive: data.isActive }),
      };
      if (Object.keys(locationChanges).length) {
        await client.vehicleLocation.updateMany({ where: { companyId, vehicleId: id }, data: locationChanges });
        if (data.isActive !== undefined) {
          await client.inventoryLocation.updateMany({
            where: { companyId, vehicleLocation: { vehicleId: id } },
            data: { isActive: data.isActive },
          });
        }
      }
      return this.find(companyId, id, client);
    },
  };
}
