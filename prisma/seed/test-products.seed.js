/**
 * Productos de prueba para una empresa existente (por defecto companyId 1, Comercial Horizonte).
 *
 *   node --env-file-if-exists=.env prisma/seed/test-products.seed.js [companyId]
 *
 * Crea (si faltan) unidades de compra/venta, marcas, categorías padre con subcategorías hoja
 * (los productos solo admiten una subcategoría hoja, como exige la API), los productos y un
 * precio APROBADO en cada lista de precios activa, para poder cotizar y vender de inmediato.
 * No crea existencias: el inventario nace de una compra recibida.
 *
 * Idempotente: todo se busca por su clave natural (nombre, SKU) antes de crearse; los códigos
 * salen del correlativo de negocio (PUN-, MAR-, CAT-, PRD-), igual que en la API.
 */
import { Prisma } from '@prisma/client';
import { loadEnvironment } from '../../src/config/environment.js';
import { createPrismaClient } from '../../src/database/prisma.js';
import { businessCodeEntities, generateBusinessCode } from '../../src/core/code-generation/business-code.js';
import { marginPercent } from '../../src/modules/pricing/product-prices.service.js';

// Unidades: nombre → código MH de la unidad de medida.
const units = {
  SALE: { Unidad: '59', Libra: '36', Litro: '23', 'Galón': '22' },
  PURCHASE: { Caja: '59', Fardo: '59', Saco: '36', 'Bidón': '22' },
};

const categories = {
  Abarrotes: ['Granos básicos', 'Aceites y grasas', 'Café y bebidas calientes', 'Pastas y harinas'],
  Bebidas: ['Gaseosas', 'Aguas y jugos'],
  'Limpieza del hogar': ['Detergentes', 'Desinfectantes'],
  'Cuidado personal': ['Jabones y shampoo', 'Papel higiénico'],
  'Ferretería': ['Herramientas', 'Electricidad'],
};

// cost = costo unitario de referencia en unidad de venta (sin IVA); margin = % sobre costo.
const products = [
  { sku: '7410001000011', name: 'Frijol rojo de seda 1 lb', brand: 'Campo Verde', category: 'Granos básicos', sale: 'Libra', purchase: 'Saco', factor: 100, presentation: 'Saco de 100 lb', cost: 0.85, margin: 30 },
  { sku: '7410001000028', name: 'Arroz blanco precocido 1 lb', brand: 'Campo Verde', category: 'Granos básicos', sale: 'Libra', purchase: 'Saco', factor: 100, presentation: 'Saco de 100 lb', cost: 0.55, margin: 30 },
  { sku: '7410001000035', name: 'Maíz blanco 1 lb', brand: 'Campo Verde', category: 'Granos básicos', sale: 'Libra', purchase: 'Saco', factor: 100, presentation: 'Saco de 100 lb', cost: 0.30, margin: 35 },
  { sku: '7410001000042', name: 'Aceite vegetal 750 ml', brand: 'Doña Rosa', category: 'Aceites y grasas', sale: 'Unidad', purchase: 'Caja', factor: 12, presentation: 'Caja de 12 botellas', cost: 2.10, margin: 25 },
  { sku: '7410001000059', name: 'Manteca vegetal 1 lb', brand: 'Doña Rosa', category: 'Aceites y grasas', sale: 'Unidad', purchase: 'Caja', factor: 24, presentation: 'Caja de 24 unidades', cost: 1.20, margin: 28 },
  { sku: '7410001000066', name: 'Café molido tostado 400 g', brand: 'Volcán', category: 'Café y bebidas calientes', sale: 'Unidad', purchase: 'Caja', factor: 20, presentation: 'Caja de 20 bolsas', cost: 3.40, margin: 35 },
  { sku: '7410001000073', name: 'Chocolate en polvo 350 g', brand: 'Volcán', category: 'Café y bebidas calientes', sale: 'Unidad', purchase: 'Caja', factor: 24, presentation: 'Caja de 24 bolsas', cost: 2.25, margin: 32 },
  { sku: '7410001000080', name: 'Espagueti 200 g', brand: 'Doña Rosa', category: 'Pastas y harinas', sale: 'Unidad', purchase: 'Fardo', factor: 40, presentation: 'Fardo de 40 bolsas', cost: 0.45, margin: 40 },
  { sku: '7410001000097', name: 'Harina de trigo 1 lb', brand: 'Doña Rosa', category: 'Pastas y harinas', sale: 'Libra', purchase: 'Saco', factor: 50, presentation: 'Saco de 50 lb', cost: 0.50, margin: 30 },
  { sku: '7410001000103', name: 'Gaseosa cola 2.5 L', brand: 'Brisa', category: 'Gaseosas', sale: 'Unidad', purchase: 'Fardo', factor: 6, presentation: 'Fardo de 6 botellas', cost: 1.35, margin: 30 },
  { sku: '7410001000110', name: 'Gaseosa naranja 600 ml', brand: 'Brisa', category: 'Gaseosas', sale: 'Unidad', purchase: 'Fardo', factor: 12, presentation: 'Fardo de 12 botellas', cost: 0.55, margin: 45 },
  { sku: '7410001000127', name: 'Agua purificada 600 ml', brand: 'Brisa', category: 'Aguas y jugos', sale: 'Unidad', purchase: 'Fardo', factor: 24, presentation: 'Fardo de 24 botellas', cost: 0.25, margin: 60 },
  { sku: '7410001000134', name: 'Agua purificada garrafón 5 gal', brand: 'Brisa', category: 'Aguas y jugos', sale: 'Galón', purchase: 'Bidón', factor: 5, presentation: 'Garrafón retornable', cost: 0.40, margin: 50 },
  { sku: '7410001000141', name: 'Jugo de naranja 1 L', brand: 'Brisa', category: 'Aguas y jugos', sale: 'Litro', purchase: 'Caja', factor: 12, presentation: 'Caja de 12 envases', cost: 1.10, margin: 35 },
  { sku: '7410001000158', name: 'Detergente en polvo 1 kg', brand: 'Brillo', category: 'Detergentes', sale: 'Unidad', purchase: 'Fardo', factor: 12, presentation: 'Fardo de 12 bolsas', cost: 2.30, margin: 28 },
  { sku: '7410001000165', name: 'Lejía 1 galón', brand: 'Brillo', category: 'Desinfectantes', sale: 'Galón', purchase: 'Caja', factor: 4, presentation: 'Caja de 4 galones', cost: 1.90, margin: 30 },
  { sku: '7410001000172', name: 'Desinfectante lavanda 1 L', brand: 'Brillo', category: 'Desinfectantes', sale: 'Litro', purchase: 'Caja', factor: 12, presentation: 'Caja de 12 botellas', cost: 1.45, margin: 35 },
  { sku: '7410001000189', name: 'Jabón de tocador 110 g', brand: 'Suave', category: 'Jabones y shampoo', sale: 'Unidad', purchase: 'Caja', factor: 72, presentation: 'Caja de 72 barras', cost: 0.48, margin: 40 },
  { sku: '7410001000196', name: 'Shampoo 400 ml', brand: 'Suave', category: 'Jabones y shampoo', sale: 'Unidad', purchase: 'Caja', factor: 12, presentation: 'Caja de 12 frascos', cost: 2.75, margin: 35 },
  { sku: '7410001000202', name: 'Papel higiénico paquete 12 rollos', brand: 'Suave', category: 'Papel higiénico', sale: 'Unidad', purchase: 'Fardo', factor: 4, presentation: 'Fardo de 4 paquetes', cost: 4.20, margin: 25 },
  { sku: '7410001000219', name: 'Martillo de uña 16 oz', brand: 'Fuerte', category: 'Herramientas', sale: 'Unidad', purchase: 'Caja', factor: 6, presentation: 'Caja de 6 unidades', cost: 6.50, margin: 45, size: '16 oz', dimensions: '33 × 13 × 3 cm' },
  { sku: '7410001000226', name: 'Cinta métrica 5 m', brand: 'Fuerte', category: 'Herramientas', sale: 'Unidad', purchase: 'Caja', factor: 12, presentation: 'Caja de 12 unidades', cost: 3.10, margin: 50, size: '5 m' },
  { sku: '7410001000233', name: 'Foco LED 9 W', brand: 'Lumina', category: 'Electricidad', sale: 'Unidad', purchase: 'Caja', factor: 50, presentation: 'Caja de 50 unidades', cost: 1.15, margin: 60 },
  { sku: '7410001000240', name: 'Extensión eléctrica 3 m', brand: 'Lumina', category: 'Electricidad', sale: 'Unidad', purchase: 'Caja', factor: 10, presentation: 'Caja de 10 unidades', cost: 3.80, margin: 40, isActive: false, description: 'Producto inactivo para probar filtros.' },
];

/** Descuento de la lista "Mayoreo" sobre el precio general. */
const listDiscount = { Mayoreo: 0.08 };

const nameKey = (name) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
const money = (value) => new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

async function ensureUnits(client, companyId, counters) {
  const byKey = new Map();
  for (const [type, entries] of Object.entries(units)) {
    for (const [name, mhCode] of Object.entries(entries)) {
      let unit = await client.productUnit.findFirst({ where: { companyId, type, name }, select: { id: true, isActive: true } });
      if (!unit) {
        const measurementUnit = await client.measurementUnit.findFirst({ where: { mhCode, isActive: true }, select: { id: true } });
        if (!measurementUnit) throw new Error(`Measurement unit with MH code ${mhCode} not found; run the base seed first.`);
        const code = await generateBusinessCode(client, businessCodeEntities.productUnit, { companyId });
        unit = await client.productUnit.create({ data: { companyId, measurementUnitId: measurementUnit.id, code, name, type }, select: { id: true, isActive: true } });
        counters.units += 1;
      }
      if (!unit.isActive) throw new Error(`Product unit "${name}" (${type}) exists but is inactive.`);
      byKey.set(`${type}:${name}`, unit.id);
    }
  }
  return byKey;
}

async function ensureCategory(client, companyId, name, parentId, counters) {
  const parentScopeId = parentId ?? 0;
  const existing = await client.productCategory.findFirst({ where: { companyId, parentScopeId, nameKey: nameKey(name) }, select: { id: true } });
  if (existing) return existing.id;
  const code = await generateBusinessCode(client, businessCodeEntities.productCategory, { companyId });
  const created = await client.productCategory.create({
    data: { companyId, parentCategoryId: parentId, parentScopeId, code, name, nameKey: nameKey(name) },
    select: { id: true },
  });
  counters.categories += 1;
  return created.id;
}

async function ensureBrand(client, companyId, name, counters) {
  const existing = await client.brand.findFirst({ where: { companyId, name }, select: { id: true } });
  if (existing) return existing.id;
  const code = await generateBusinessCode(client, businessCodeEntities.brand, { companyId });
  counters.brands += 1;
  return (await client.brand.create({ data: { companyId, code, name }, select: { id: true } })).id;
}

export async function seedTestProducts(client, companyId) {
  const company = await client.company.findUnique({ where: { id: companyId }, select: { legalName: true } });
  if (!company) throw new Error(`Company ${companyId} does not exist.`);
  const approver = await client.companyMembership.findFirst({ where: { companyId, status: 'ACTIVE' }, orderBy: { id: 'asc' }, select: { userId: true } });
  const priceLists = await client.priceList.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true } });

  return client.$transaction(async (tx) => {
    const counters = { units: 0, categories: 0, brands: 0, products: 0, prices: 0 };
    const unitIds = await ensureUnits(tx, companyId, counters);

    const categoryIds = new Map();
    for (const [parent, children] of Object.entries(categories)) {
      const parentId = await ensureCategory(tx, companyId, parent, null, counters);
      for (const child of children) categoryIds.set(child, await ensureCategory(tx, companyId, child, parentId, counters));
    }

    const brandIds = new Map();
    for (const name of new Set(products.map((item) => item.brand))) brandIds.set(name, await ensureBrand(tx, companyId, name, counters));

    const skipped = [];
    for (const item of products) {
      let product = await tx.product.findFirst({ where: { companyId, sku: item.sku }, select: { id: true, internalCode: true } });
      if (product) skipped.push(`${item.name} (${product.internalCode})`);
      else {
        const internalCode = await generateBusinessCode(tx, businessCodeEntities.product, { companyId });
        product = await tx.product.create({
          data: {
            companyId, internalCode, sku: item.sku, name: item.name, presentation: item.presentation,
            size: item.size ?? null, dimensions: item.dimensions ?? null,
            description: item.description ?? 'Producto de prueba.',
            productCategoryId: categoryIds.get(item.category), brandId: brandIds.get(item.brand),
            purchaseUnitId: unitIds.get(`PURCHASE:${item.purchase}`), saleUnitId: unitIds.get(`SALE:${item.sale}`),
            purchaseToSaleFactor: item.factor, isActive: item.isActive ?? true,
          },
          select: { id: true, internalCode: true },
        });
        counters.products += 1;
      }

      // Precio aprobado vigente por lista (sin IVA); se omite si la lista ya tiene uno.
      if (!approver || item.isActive === false) continue;
      const basePrice = money(item.cost * (1 + item.margin / 100));
      for (const list of priceLists) {
        const current = await tx.productPrice.findFirst({ where: { companyId, priceListId: list.id, productId: product.id, status: 'APPROVED', validTo: null }, select: { id: true } });
        if (current) continue;
        const unitPrice = money(basePrice.times(1 - (listDiscount[list.name] ?? 0)));
        const at = new Date();
        await tx.productPrice.create({
          data: {
            companyId, priceListId: list.id, productId: product.id, unitPrice, minUnitPrice: money(unitPrice.times(0.95)),
            referenceCost: item.cost, marginPercent: marginPercent(unitPrice, item.cost), status: 'APPROVED', validFrom: at,
            requestedByUserId: approver.userId, approvedByUserId: approver.userId, approvedAt: at, notes: 'Precio de prueba.',
          },
        });
        counters.prices += 1;
      }
    }
    return {
      company: company.legalName, created: counters, skippedProducts: skipped,
      priceLists: priceLists.map((list) => list.name), ...(approver ? {} : { warning: 'No active member found: prices were not created.' }),
    };
  }, { timeout: 120000 });
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('prisma/seed/test-products.seed.js')) {
  const environment = loadEnvironment();
  const prisma = createPrismaClient({ databaseUrl: environment.databaseUrl });
  const companyId = Number(process.argv[2] ?? 1);
  try {
    const summary = await seedTestProducts(prisma, companyId);
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}
