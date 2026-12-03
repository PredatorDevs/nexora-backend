const user = { select: { id: true, displayName: true } };
const customerSelect = {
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
  customer: { select: customerSelect },
  priceList: { select: { id: true, code: true, name: true } },
  sale: { select: { id: true, code: true } },
  seller: { select: { id: true, code: true, firstNames: true, lastNames: true } },
  createdBy: user, issuedBy: user, acceptedBy: user, rejectedBy: user, cancelledBy: user,
  details: {
    orderBy: { lineNumber: 'asc' },
    include: {
      product: { select: { id: true, internalCode: true, name: true } },
      saleUnit: { select: { id: true, code: true, name: true } },
    },
  },
};
const listInclude = {
  branch: include.branch,
  customer: { select: { id: true, code: true, legalName: true } },
  priceList: include.priceList,
  createdBy: user,
};

export function createSalesQuotationsRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, status, customerId, branchId, dateFrom, dateTo, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(status ? { status } : {}),
        ...(customerId ? { customerId } : {}),
        ...(branchId ? { branchId } : {}),
        ...(dateFrom || dateTo ? { quotationDate: { ...(dateFrom ? { gte: new Date(dateFrom) } : {}), ...(dateTo ? { lte: new Date(dateTo) } : {}) } } : {}),
        ...(search ? { OR: [{ code: { contains: search } }, { customer: { legalName: { contains: search } } }] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.salesQuotation.findMany({ where, include: listInclude, skip: (page - 1) * pageSize, take: pageSize, orderBy: { [sortBy]: sortOrder } }),
        prisma.salesQuotation.count({ where }),
      ]);
      return { items, total };
    },
    find(companyId, id, client = prisma) {
      return client.salesQuotation.findFirst({ where: { id, companyId }, include });
    },
    /** RN-VEN-015: vencimiento automático al consultar. */
    expireOverdue(companyId, today, client = prisma) {
      return client.salesQuotation.updateMany({
        where: { companyId, status: { in: ['ISSUED', 'ACCEPTED'] }, validUntil: { lt: today } },
        data: { status: 'EXPIRED', expiredAt: new Date() },
      });
    },
    findCustomer(companyId, id, client = prisma) {
      return client.customer.findFirst({ where: { id, companyId }, select: customerSelect });
    },
    findBranch(companyId, id, client = prisma) {
      return client.branch.findFirst({ where: { id, companyId }, select: { id: true, isActive: true } });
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
    findProducts(companyId, ids, client = prisma) {
      return client.product.findMany({ where: { companyId, id: { in: ids } }, select: { id: true, internalCode: true, name: true, isActive: true, saleUnitId: true } });
    },
    findCompany(companyId, client = prisma) {
      return client.company.findUnique({
        where: { id: companyId },
        select: { legalName: true, commercialName: true, nit: true, nrc: true, addressLine: true, phone: true, email: true, timezone: true, locale: true },
      });
    },
    async create(data, details, client = prisma) {
      const created = await client.salesQuotation.create({ data, select: { id: true } });
      await client.salesQuotationDetail.createMany({ data: details.map((item) => ({ ...item, companyId: data.companyId, salesQuotationId: created.id })) });
      return this.find(data.companyId, created.id, client);
    },
    async update(companyId, id, expectedUpdatedAt, data, details, client = prisma) {
      const result = await client.salesQuotation.updateMany({ where: { id, companyId, status: 'DRAFT', updatedAt: expectedUpdatedAt }, data });
      if (result.count !== 1) return null;
      if (details) {
        await client.salesQuotationDetail.deleteMany({ where: { companyId, salesQuotationId: id } });
        await client.salesQuotationDetail.createMany({ data: details.map((item) => ({ ...item, companyId, salesQuotationId: id })) });
      }
      return this.find(companyId, id, client);
    },
    transition(companyId, id, expectedUpdatedAt, from, data, client = prisma) {
      return client.salesQuotation.updateMany({ where: { id, companyId, status: { in: from }, updatedAt: expectedUpdatedAt }, data });
    },
  };
}
