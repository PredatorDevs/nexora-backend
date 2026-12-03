const select = {
  id: true,
  companyId: true,
  warehouseId: true,
  code: true,
  aisle: true,
  rack: true,
  level: true,
  position: true,
  capacity: true,
  capacityUnit: true,
  notes: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  warehouse: {
    select: {
      id: true,
      code: true,
      name: true,
      branchId: true,
      locationSeparator: true,
      isActive: true,
      branch: { select: { id: true, code: true, name: true } },
    },
  },
};

export function createLocationsRepository(prisma) {
  return {
    async list(
      companyId,
      {
        page,
        pageSize,
        search,
        branchId,
        warehouseId,
        isActive,
        sortBy,
        sortOrder,
      },
    ) {
      const where = {
        companyId,
        ...(warehouseId ? { warehouseId } : {}),
        ...(branchId ? { warehouse: { branchId } } : {}),
        ...(isActive === undefined ? {} : { isActive }),
        ...(search
          ? {
              OR: [
                { code: { contains: search } },
                { aisle: { contains: search } },
                { rack: { contains: search } },
                { level: { contains: search } },
                { position: { contains: search } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        prisma.location.findMany({
          where,
          select,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { [sortBy]: sortOrder },
        }),
        prisma.location.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.location.findFirst({ where: { id, companyId }, select });
    },
    findWarehouse(companyId, warehouseId, client = prisma) {
      return client.warehouse.findFirst({
        where: { id: warehouseId, companyId },
        select: {
          id: true,
          isActive: true,
          company: { select: { status: true } },
        },
      });
    },
    /** Crea la ubicación y su ubicación de inventario WAREHOUSE (ERS v1.1 §6.9.9.2). */
    async create(companyId, data, client = prisma) {
      const created = await client.location.create({ data: { companyId, ...data }, select });
      await client.inventoryLocation.create({
        data: { companyId, locationType: 'WAREHOUSE', locationId: created.id, isActive: created.isActive },
      });
      return created;
    },
    findCoordinateConflicts(
      companyId,
      warehouseId,
      coordinates,
      client = prisma,
    ) {
      return client.location.findMany({
        where: { companyId, warehouseId, OR: coordinates },
        select: { aisle: true, rack: true, level: true, position: true },
      });
    },
    async createBulk(companyId, data, client = prisma) {
      await client.location.createMany({
        data: data.map((value) => ({ companyId, ...value })),
      });
      // Los códigos LOC son únicos por almacén, no por empresa: filtrar también por almacén.
      const created = await client.location.findMany({
        where: {
          companyId,
          warehouseId: { in: [...new Set(data.map(({ warehouseId }) => warehouseId))] },
          code: { in: data.map(({ code }) => code) },
        },
        select,
        orderBy: { code: 'asc' },
      });
      await client.inventoryLocation.createMany({
        data: created.map((location) => ({
          companyId, locationType: 'WAREHOUSE', locationId: location.id, isActive: location.isActive,
        })),
      });
      return created;
    },
    async update(companyId, id, expectedUpdatedAt, data, client = prisma) {
      const result = await client.location.updateMany({
        where: { id, companyId, updatedAt: expectedUpdatedAt },
        data,
      });
      if (result.count !== 1) return null;
      if (data.isActive !== undefined) {
        await client.inventoryLocation.updateMany({
          where: { companyId, locationId: id },
          data: { isActive: data.isActive },
        });
      }
      return this.find(companyId, id, client);
    },
  };
}
