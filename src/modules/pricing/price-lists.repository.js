const select = {
  id: true, companyId: true, code: true, name: true, description: true,
  isDefault: true, isActive: true, createdAt: true, updatedAt: true,
  _count: { select: { customers: true } },
};

export function createPriceListsRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, isActive, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(isActive === undefined ? {} : { isActive }),
        ...(search ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.priceList.findMany({ where, select, skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ isDefault: 'desc' }, { [sortBy]: sortOrder }] }),
        prisma.priceList.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.priceList.findFirst({ where: { id, companyId }, select });
    },
    findDefault(companyId, client = prisma) {
      return client.priceList.findFirst({ where: { companyId, isDefault: true }, select });
    },
    create(companyId, data, client = prisma) {
      return client.priceList.create({ data: { companyId, ...data }, select });
    },
    async update(companyId, id, expectedUpdatedAt, data, client = prisma) {
      const result = await client.priceList.updateMany({ where: { id, companyId, ...(expectedUpdatedAt ? { updatedAt: expectedUpdatedAt } : {}) }, data });
      return result.count === 1 ? this.find(companyId, id, client) : null;
    },
    /** Serializa los cambios de lista predeterminada de la empresa. */
    async lockCompanyLists(companyId, client = prisma) {
      await client.$queryRaw`SELECT id FROM price_lists WHERE company_id = ${companyId} FOR UPDATE`;
    },
  };
}
