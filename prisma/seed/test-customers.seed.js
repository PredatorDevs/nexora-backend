/**
 * Clientes de prueba para una empresa existente (por defecto companyId 1, Comercial Horizonte).
 *
 *   node --env-file-if-exists=.env prisma/seed/test-customers.seed.js [companyId]
 *
 * Idempotente: un cliente cuyo documento ya existe en la empresa se omite. Cada registro
 * pasa por `normalizeCustomerFiscalData` (RN-CLI-001/002), igual que la API, y su código
 * sale del correlativo de negocio (`CLI-######`).
 */
import { loadEnvironment } from '../../src/config/environment.js';
import { createPrismaClient } from '../../src/database/prisma.js';
import { businessCodeEntities, generateBusinessCode } from '../../src/core/code-generation/business-code.js';
import { normalizeCustomerFiscalData } from '../../src/modules/customers/customers.service.js';

/** DUI con dígito verificador válido a partir de 8 dígitos. */
function dui(base) {
  const sum = base.split('').reduce((total, digit, index) => total + Number(digit) * (9 - index), 0);
  return `${base}-${(10 - (sum % 10)) % 10}`;
}

// address: índice del distrito de El Salvador a usar; foreign: abreviatura del país.
const customers = [
  {
    personType: 'JURIDICA', legalName: 'Supermercados La Económica, S.A. de C.V.', commercialName: 'La Económica',
    documentType: 'NIT', documentNumber: '0614-150398-101-4', nrc: '812001-3', taxpayerType: 'LARGE', isWithholdingAgent: true,
    address: 0, addressLine: 'Boulevard Los Héroes, edificio 3', email: 'compras@laeconomica.test', phone: '+503 2260-1100',
    defaultPaymentCondition: 'CREDIT', creditDays: 30, creditLimit: 25000, priceList: 'Mayoreo',
    contacts: [{ fullName: 'Marta Elena Quintanilla', jobTitle: 'Jefa de compras', phone: '+503 7012-3344', email: 'mquintanilla@laeconomica.test', isPrimary: true },
      { fullName: 'Roberto Alvarado', jobTitle: 'Cuentas por pagar', email: 'pagos@laeconomica.test' }],
  },
  {
    personType: 'JURIDICA', legalName: 'Ferretería El Constructor, S.A. de C.V.', commercialName: 'El Constructor',
    documentType: 'NIT', documentNumber: '0614-220705-102-1', nrc: '812002-1', taxpayerType: 'MEDIUM',
    address: 1, addressLine: 'Calle Arce #845', email: 'ventas@elconstructor.test', phone: '+503 2221-4455',
    defaultPaymentCondition: 'CREDIT', creditDays: 15, creditLimit: 8000,
    contacts: [{ fullName: 'Luis Fernando Mejía', jobTitle: 'Gerente general', phone: '+503 7788-1020', isPrimary: true }],
  },
  {
    personType: 'JURIDICA', legalName: 'Tiendas Don Chepe, S.A. de C.V.', commercialName: 'Don Chepe',
    documentType: 'NIT', documentNumber: '0210-030612-103-8', nrc: '812003-0', taxpayerType: 'SMALL',
    address: 2, addressLine: 'Avenida Independencia, local 7', email: 'donchepe@tiendas.test', phone: '+503 2440-7788',
    defaultPaymentCondition: 'CASH',
    contacts: [{ fullName: 'José Antonio Peña', jobTitle: 'Propietario', phone: '+503 7600-1234', isPrimary: true }],
  },
  {
    personType: 'JURIDICA', legalName: 'Fundación Manos Unidas', commercialName: 'Manos Unidas',
    documentType: 'NIT', documentNumber: '0614-110810-104-6', nrc: '812004-8', taxpayerType: 'SMALL',
    isVatExempt: true, exemptionReference: 'Resolución MH 12-2024 (exención IVA, entidad sin fines de lucro)',
    address: 3, addressLine: 'Colonia Escalón, pasaje 4 #12', email: 'admin@manosunidas.test', phone: '+503 2263-9090',
    defaultPaymentCondition: 'CREDIT', creditDays: 30, creditLimit: 3000,
    contacts: [{ fullName: 'Sandra Beatriz Orellana', jobTitle: 'Administradora', email: 'sorellana@manosunidas.test', isPrimary: true }],
  },
  {
    personType: 'JURIDICA', legalName: 'Restaurantes Típicos del Valle, S.A. de C.V.', commercialName: 'Típicos del Valle',
    documentType: 'NIT', documentNumber: '0511-050515-105-2', nrc: '812005-6', taxpayerType: 'MEDIUM', isWithholdingAgent: true,
    address: 4, addressLine: 'Carretera al Puerto, km 12', email: 'compras@tipicosvalle.test', phone: '+503 2338-5566',
    defaultPaymentCondition: 'CREDIT', creditDays: 8, creditLimit: 5000, priceList: 'Mayoreo',
  },
  {
    personType: 'NATURAL', legalName: 'María José Hernández López', commercialName: 'Abarrotes María José',
    documentType: 'NIT', documentNumber: dui('04512378'), nrc: '812006-4', taxpayerType: 'SMALL',
    address: 5, addressLine: 'Barrio El Centro, 2a calle poniente #15', email: 'mariajose.abarrotes@correo.test', phone: '+503 7123-4567',
    defaultPaymentCondition: 'CREDIT', creditDays: 8, creditLimit: 1500,
  },
  {
    personType: 'NATURAL', legalName: 'Carlos Alberto Ramírez Guevara',
    documentType: 'DUI', documentNumber: dui('03987654'),
    address: 6, addressLine: 'Residencial Las Flores, casa 22', email: 'carlos.ramirez@correo.test', phone: '+503 7890-1122',
  },
  {
    personType: 'NATURAL', legalName: 'Ana Gabriela Martínez Flores',
    documentType: 'DUI', documentNumber: dui('05432109'),
    address: 7, phone: '+503 7345-6789',
  },
  {
    personType: 'NATURAL', legalName: 'Kevin Josué Portillo Castro',
    documentType: 'DUI', documentNumber: dui('06123498'), email: 'kevin.portillo@correo.test',
    address: 8, notes: 'Cliente inactivo para probar filtros.', isActive: false,
  },
  {
    personType: 'JURIDICA', legalName: 'Distribuidora Centroamericana, S.A.', commercialName: 'DICENSA',
    documentType: 'OTHER', documentNumber: 'GT-NIT-4587123-9', foreign: 'GT',
    addressLine: 'Zona 4, 7a avenida 12-30, Ciudad de Guatemala', email: 'import@dicensa.test', phone: '+502 2334-5566',
    defaultPaymentCondition: 'CREDIT', creditDays: 30, creditLimit: 15000,
    contacts: [{ fullName: 'Héctor Ruiz', jobTitle: 'Gerente de importaciones', email: 'hruiz@dicensa.test', isPrimary: true }],
  },
  {
    personType: 'NATURAL', legalName: 'Daniela Soto Aguilar',
    documentType: 'PASSPORT', documentNumber: 'HN-E1234567', foreign: 'HN',
    addressLine: 'Colonia Palmira, Tegucigalpa', email: 'dsoto@correo.test',
  },
];

async function resolveAddresses(client, company) {
  const districts = await client.district.findMany({
    where: { isActive: true, municipality: { isActive: true, department: { isActive: true } } },
    select: { id: true, municipalityId: true, municipality: { select: { departmentId: true } } },
    orderBy: { id: 'asc' },
  });
  if (!districts.length) throw new Error('No active El Salvador districts found; run the base seed first.');
  const step = Math.max(1, Math.floor(districts.length / 10));
  return (index) => {
    const district = districts[(index * step) % districts.length];
    return { countryId: company.countryId, departmentId: district.municipality.departmentId, municipalityId: district.municipalityId, districtId: district.id };
  };
}

export async function seedTestCustomers(client, companyId) {
  const company = await client.company.findUnique({ where: { id: companyId }, select: { id: true, countryId: true, legalName: true } });
  if (!company) throw new Error(`Company ${companyId} does not exist.`);
  const addressFor = await resolveAddresses(client, company);
  const activities = await client.economicActivity.findMany({ where: { isActive: true }, select: { id: true }, orderBy: { id: 'asc' }, take: 50 });
  const priceLists = await client.priceList.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true } });
  const countries = await client.country.findMany({ where: { abbreviation: { in: ['GT', 'HN'] }, isActive: true }, select: { id: true, abbreviation: true } });

  const result = { created: [], skipped: [] };
  for (const [index, { address, foreign, priceList, contacts = [], isActive = true, ...fields }] of customers.entries()) {
    let location;
    if (foreign) {
      const country = countries.find((item) => item.abbreviation === foreign);
      if (!country) { result.skipped.push(`${fields.legalName} (country ${foreign} not found)`); continue; }
      location = { countryId: country.id };
    } else location = addressFor(address);

    const data = normalizeCustomerFiscalData({
      taxpayerType: 'NONE', defaultPaymentCondition: 'CASH', creditDays: 0, creditLimit: 0,
      ...fields, ...location,
      economicActivityId: fields.nrc ? activities[(index * 7) % activities.length]?.id ?? null : null,
      priceListId: priceList ? priceLists.find((item) => item.name === priceList)?.id ?? null : null,
    });

    const existing = await client.customer.findFirst({
      where: { companyId, OR: [{ documentType: data.documentType, documentNumber: data.documentNumber }, ...(data.nrc ? [{ nrc: data.nrc }] : [])] },
      select: { code: true },
    });
    if (existing) { result.skipped.push(`${data.legalName} (${existing.code})`); continue; }

    const created = await client.$transaction(async (tx) => {
      const code = await generateBusinessCode(tx, businessCodeEntities.customer, { companyId });
      const customer = await tx.customer.create({ data: { companyId, code, ...data, isActive }, select: { id: true, code: true } });
      for (const contact of contacts)
        await tx.customerContact.create({ data: { companyId, customerId: customer.id, isPrimary: false, ...contact } });
      return customer;
    });
    result.created.push(`${created.code} ${data.legalName}`);
  }
  return { company: company.legalName, ...result };
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('prisma/seed/test-customers.seed.js')) {
  const environment = loadEnvironment();
  const prisma = createPrismaClient({ databaseUrl: environment.databaseUrl });
  const companyId = Number(process.argv[2] ?? 1);
  try {
    const summary = await seedTestCustomers(prisma, companyId);
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}
