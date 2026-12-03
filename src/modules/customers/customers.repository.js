const customerSelect = {
  id: true, companyId: true, code: true, isFinalConsumer: true, personType: true,
  legalName: true, commercialName: true, documentType: true, documentNumber: true, nrc: true,
  taxpayerType: true, economicActivityId: true, isWithholdingAgent: true, isVatExempt: true,
  exemptionReference: true, countryId: true, departmentId: true, municipalityId: true,
  districtId: true, addressLine: true, email: true, phone: true, defaultPaymentCondition: true,
  creditDays: true, creditLimit: true, priceListId: true, notes: true, isActive: true, createdAt: true, updatedAt: true,
  economicActivity: { select: { id: true, code: true, name: true } },
  priceList: { select: { id: true, code: true, name: true, isActive: true } },
  country: { select: { id: true, name: true, abbreviation: true } },
  department: { select: { id: true, name: true } },
  municipality: { select: { id: true, name: true } },
  district: { select: { id: true, name: true } },
};
const contactSelect = {
  id: true, companyId: true, customerId: true, fullName: true, jobTitle: true,
  phone: true, email: true, isPrimary: true, notes: true, isActive: true,
  createdAt: true, updatedAt: true,
};

export function createCustomersRepository(prisma) {
  return {
    async list(companyId, { page, pageSize, search, isActive, hasNrc, taxpayerType, countryId, sortBy, sortOrder }) {
      const where = {
        companyId,
        ...(isActive === undefined ? {} : { isActive }),
        ...(hasNrc === undefined ? {} : { nrc: hasNrc ? { not: null } : null }),
        ...(taxpayerType ? { taxpayerType } : {}),
        ...(countryId ? { countryId } : {}),
        ...(search ? { OR: [
          { code: { contains: search } }, { legalName: { contains: search } },
          { commercialName: { contains: search } }, { documentNumber: { contains: search } },
          { nrc: { contains: search } }, { email: { contains: search } },
        ] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.customer.findMany({
          where, select: customerSelect, skip: (page - 1) * pageSize, take: pageSize,
          orderBy: [{ isFinalConsumer: 'desc' }, { [sortBy]: sortOrder }],
        }),
        prisma.customer.count({ where }),
      ]);
      return { items, total };
    },
    findCustomer(companyId, customerId, client = prisma) {
      return client.customer.findFirst({ where: { id: customerId, companyId }, select: customerSelect });
    },
    findFinalConsumer(companyId, client = prisma) {
      return client.customer.findFirst({ where: { companyId, isFinalConsumer: true }, select: customerSelect });
    },
    async findReferences(companyId, { countryId, departmentId, municipalityId, districtId, economicActivityId, priceListId }, client = prisma) {
      const [company, country, district, economicActivity, priceList] = await Promise.all([
        client.company.findUnique({ where: { id: companyId }, select: { id: true, status: true, countryId: true } }),
        client.country.findFirst({ where: { id: countryId, isActive: true }, select: { id: true, abbreviation: true } }),
        departmentId && municipalityId && districtId
          ? client.district.findFirst({
              where: {
                id: districtId, municipalityId, isActive: true,
                municipality: { departmentId, isActive: true, department: { isActive: true } },
              },
              select: { id: true },
            })
          : Promise.resolve(null),
        economicActivityId
          ? client.economicActivity.findFirst({ where: { id: economicActivityId, isActive: true }, select: { id: true } })
          : Promise.resolve(null),
        priceListId
          ? client.priceList.findFirst({ where: { id: priceListId, companyId, isActive: true }, select: { id: true } })
          : Promise.resolve(null),
      ]);
      return { company, country, district, economicActivity, priceList };
    },
    createCustomer(companyId, data, client = prisma) {
      return client.customer.create({ data: { companyId, ...data }, select: customerSelect });
    },
    async updateCustomer(companyId, customerId, expectedUpdatedAt, data, client = prisma) {
      const result = await client.customer.updateMany({ where: { id: customerId, companyId, updatedAt: expectedUpdatedAt }, data });
      return result.count === 1 ? this.findCustomer(companyId, customerId, client) : null;
    },
    async listContacts(companyId, customerId, { page, pageSize, search, isActive, sortBy, sortOrder }) {
      const where = {
        companyId, customerId,
        ...(isActive === undefined ? {} : { isActive }),
        ...(search ? { OR: [
          { fullName: { contains: search } }, { jobTitle: { contains: search } }, { email: { contains: search } },
        ] } : {}),
      };
      const [items, total] = await Promise.all([
        prisma.customerContact.findMany({ where, select: contactSelect, skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ isPrimary: 'desc' }, { [sortBy]: sortOrder }] }),
        prisma.customerContact.count({ where }),
      ]);
      return { items, total };
    },
    findContact(companyId, customerId, contactId, client = prisma) {
      return client.customerContact.findFirst({ where: { id: contactId, companyId, customerId }, select: contactSelect });
    },
    findPrimaryContact(companyId, customerId, client = prisma) {
      return client.customerContact.findFirst({ where: { companyId, customerId, isPrimary: true, isActive: true }, select: contactSelect });
    },
    createContact(companyId, customerId, data, client = prisma) {
      return client.customerContact.create({ data: { companyId, customerId, ...data }, select: contactSelect });
    },
    async updateContact(companyId, customerId, contactId, expectedUpdatedAt, data, client = prisma) {
      const result = await client.customerContact.updateMany({ where: { id: contactId, companyId, customerId, updatedAt: expectedUpdatedAt }, data });
      return result.count === 1 ? this.findContact(companyId, customerId, contactId, client) : null;
    },
  };
}
