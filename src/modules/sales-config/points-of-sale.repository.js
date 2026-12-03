const select = {
  id: true, companyId: true, branchId: true, code: true, name: true,
  mhEstablishmentCode: true, mhPointOfSaleCode: true, defaultWarehouseId: true,
  isActive: true, createdAt: true, updatedAt: true,
  branch: { select: { id: true, code: true, name: true, isActive: true } },
  defaultWarehouse: { select: { id: true, code: true, name: true, branchId: true, isActive: true } },
};
const sequenceSelect = { id: true, companyId: true, pointOfSaleId: true, documentType: true, nextNumber: true, prefix: true, updatedAt: true };

export function createPointsOfSaleRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, branchId, isActive, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(branchId ? { branchId } : {}),
        ...(isActive === undefined ? {} : { isActive }),
        ...(search ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.pointOfSale.findMany({ where, select, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortOrder } }),
        prisma.pointOfSale.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.pointOfSale.findFirst({ where: { id, companyId }, select });
    },
    findBranch(companyId, id, client = prisma) {
      return client.branch.findFirst({ where: { id, companyId }, select: { id: true, isActive: true } });
    },
    findWarehouse(companyId, id, client = prisma) {
      return client.warehouse.findFirst({ where: { id, companyId }, select: { id: true, branchId: true, isActive: true } });
    },
    create(companyId, data, sequenceTypes, client = prisma) {
      return client.pointOfSale.create({
        data: { companyId, ...data, documentSequences: { create: sequenceTypes.map((documentType) => ({ companyId, documentType })) } },
        select,
      });
    },
    async update(companyId, id, expectedUpdatedAt, data, client = prisma) {
      const result = await client.pointOfSale.updateMany({ where: { id, companyId, updatedAt: expectedUpdatedAt }, data });
      return result.count === 1 ? this.find(companyId, id, client) : null;
    },
    listSequences(companyId, pointOfSaleId, client = prisma) {
      return client.documentSequence.findMany({ where: { companyId, pointOfSaleId }, select: sequenceSelect, orderBy: { documentType: 'asc' } });
    },
    findSequence(companyId, pointOfSaleId, documentType, client = prisma) {
      return client.documentSequence.findFirst({ where: { companyId, pointOfSaleId, documentType }, select: sequenceSelect });
    },
    async updateSequence(companyId, id, expectedUpdatedAt, data, client = prisma) {
      const result = await client.documentSequence.updateMany({ where: { id, companyId, updatedAt: expectedUpdatedAt }, data });
      return result.count === 1 ? client.documentSequence.findFirst({ where: { id, companyId }, select: sequenceSelect }) : null;
    },
  };
}
