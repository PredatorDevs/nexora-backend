const user = { select: { id: true, displayName: true } };
const productSelect = {
  id: true, internalCode: true, name: true, isActive: true,
  saleUnit: { select: { code: true, name: true } },
  productCategory: { select: { id: true, name: true, parentCategoryId: true } },
  brand: { select: { id: true, name: true } },
};
const priceInclude = {
  priceList: { select: { id: true, code: true, name: true } },
  product: { select: productSelect },
  requestedBy: user, approvedBy: user, rejectedBy: user,
};
const productWhere = (companyId, { search, categoryId, brandId }) => ({
  companyId, isActive: true,
  ...(brandId ? { brandId } : {}),
  ...(categoryId ? { OR: [{ productCategoryId: categoryId }, { productCategory: { parentCategoryId: categoryId } }] } : {}),
  ...(search ? { AND: [{ OR: [{ internalCode: { contains: search } }, { name: { contains: search } }, { sku: { contains: search } }] }] } : {}),
});

export function createProductPricesRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, priceListId, productId, status, sortBy, sortOrder }) {
      const where = { companyId, ...(priceListId ? { priceListId } : {}), ...(productId ? { productId } : {}), ...(status ? { status } : {}) };
      const [items, total] = await Promise.all([
        prisma.productPrice.findMany({ where, include: priceInclude, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortOrder } }),
        prisma.productPrice.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.productPrice.findFirst({ where: { id, companyId }, include: priceInclude });
    },
    findPriceList(companyId, id, client = prisma) {
      return client.priceList.findFirst({ where: { id, companyId }, select: { id: true, isActive: true } });
    },
    findProduct(companyId, id, client = prisma) {
      return client.product.findFirst({ where: { id, companyId }, select: { id: true, isActive: true, internalCode: true } });
    },
    /** Productos activos que cumplen el filtro, con costo promedio. */
    findProducts(companyId, filter, client = prisma) {
      return client.product.findMany({
        where: productWhere(companyId, filter),
        select: { ...productSelect, inventoryCostAverages: { select: { averageUnitCost: true } } },
        orderBy: { internalCode: 'asc' },
      });
    },
    /** Precios vigentes (APPROVED sin fin) y propuestas pendientes de una lista. */
    findOpenPrices(companyId, priceListId, productIds, client = prisma) {
      return client.productPrice.findMany({
        where: {
          companyId, priceListId,
          ...(productIds ? { productId: { in: productIds } } : {}),
          OR: [{ status: 'APPROVED', validTo: null }, { status: 'PENDING_APPROVAL' }],
        },
        include: { requestedBy: user },
      });
    },
    async averageCost(companyId, productId, client = prisma) {
      const row = await client.inventoryCostAverage.findFirst({ where: { companyId, productId }, select: { averageUnitCost: true } });
      return row?.averageUnitCost ?? null;
    },
    /** Serializa las operaciones sobre los precios de (lista, producto). */
    async lockListProduct(companyId, priceListId, productId, client = prisma) {
      await client.$queryRaw`SELECT id FROM product_prices WHERE company_id = ${companyId} AND price_list_id = ${priceListId} AND product_id = ${productId} FOR UPDATE`;
    },
    findPending(companyId, priceListId, productId, client = prisma) {
      return client.productPrice.findFirst({ where: { companyId, priceListId, productId, status: 'PENDING_APPROVAL' }, select: { id: true } });
    },
    create(data, client = prisma) {
      return client.productPrice.create({ data, include: priceInclude });
    },
    createMany(data, client = prisma) {
      return client.productPrice.createMany({ data });
    },
    supersedeApproved(companyId, priceListId, productId, at, client = prisma) {
      return client.productPrice.updateMany({
        where: { companyId, priceListId, productId, status: 'APPROVED', validTo: null },
        data: { status: 'SUPERSEDED', validTo: at },
      });
    },
    transition(companyId, id, expectedUpdatedAt, data, client = prisma) {
      return client.productPrice.updateMany({ where: { id, companyId, status: 'PENDING_APPROVAL', updatedAt: expectedUpdatedAt }, data });
    },
    /** RN-PRE-004: precio aprobado vigente (para cotizaciones y ventas). */
    findApplicablePrice(companyId, priceListId, productId, client = prisma) {
      return client.productPrice.findFirst({
        where: { companyId, priceListId, productId, status: 'APPROVED', validTo: null },
        select: { id: true, unitPrice: true, minUnitPrice: true, validFrom: true },
      });
    },
  };
}
