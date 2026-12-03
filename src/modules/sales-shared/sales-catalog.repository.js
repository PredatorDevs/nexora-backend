import { Prisma } from '@prisma/client';

/** Productos vendibles con precio aprobado de la lista y existencias informativas por sucursal. */
export function createSalesCatalogRepository(prisma) {
  return {
    async productOptions(companyId, { search, priceListId, branchId, productIds, take = 30 }) {
      const products = await prisma.product.findMany({
        where: {
          companyId, isActive: true,
          ...(productIds ? { id: { in: productIds } } : {}),
          ...(search ? { OR: [{ internalCode: { contains: search } }, { name: { contains: search } }, { sku: { contains: search } }] } : {}),
        },
        select: { id: true, internalCode: true, name: true, saleUnitId: true, saleUnit: { select: { id: true, code: true, name: true } } },
        orderBy: { internalCode: 'asc' },
        take,
      });
      const ids = products.map((product) => product.id);
      const [prices, balances] = await Promise.all([
        priceListId ? prisma.productPrice.findMany({
          where: { companyId, priceListId, productId: { in: ids }, status: 'APPROVED', validTo: null },
          select: { productId: true, unitPrice: true, minUnitPrice: true },
        }) : [],
        branchId ? prisma.inventoryLocationDetail.findMany({
          where: {
            companyId, quantity: { gt: 0 }, inventoryLot: { productId: { in: ids } },
            inventoryLocation: { locationType: 'WAREHOUSE', location: { warehouse: { branchId } } },
          },
          select: { quantity: true, inventoryLot: { select: { productId: true } } },
        }) : [],
      ]);
      const priceBy = new Map(prices.map((price) => [price.productId, price]));
      const stockBy = new Map();
      for (const balance of balances) {
        const key = balance.inventoryLot.productId;
        stockBy.set(key, (stockBy.get(key) ?? new Prisma.Decimal(0)).plus(balance.quantity));
      }
      return products.map((product) => ({
        ...product,
        price: priceBy.get(product.id) ?? null,
        branchStock: branchId ? (stockBy.get(product.id) ?? new Prisma.Decimal(0)) : null,
      }));
    },
    /** RN-PRE-004: precios aprobados vigentes por producto en una lista. */
    async applicablePrices(companyId, priceListId, productIds, client = prisma) {
      const rows = await client.productPrice.findMany({
        where: { companyId, priceListId, productId: { in: productIds }, status: 'APPROVED', validTo: null },
        select: { productId: true, unitPrice: true, minUnitPrice: true },
      });
      return new Map(rows.map((row) => [row.productId, row]));
    },
  };
}
