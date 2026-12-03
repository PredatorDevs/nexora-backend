/**
 * Aislamiento entre empresas (ERS §6.13.10, RN multiempresa): cada consulta que los
 * repositorios de la v1.1 envían a Prisma debe ir acotada por la empresa activa. Se
 * ejecuta cada método con un cliente que registra las llamadas, sin base de datos.
 */
import { describe, expect, it } from 'vitest';
import { createCustomersRepository } from '../../../src/modules/customers/customers.repository.js';
import { createEmployeesRepository } from '../../../src/modules/employees/employees.repository.js';
import { createInventoryTransfersRepository } from '../../../src/modules/inventory-transfers/inventory-transfers.repository.js';
import { createPriceListsRepository } from '../../../src/modules/pricing/price-lists.repository.js';
import { createProductPricesRepository } from '../../../src/modules/pricing/product-prices.repository.js';
import { createPointsOfSaleRepository } from '../../../src/modules/sales-config/points-of-sale.repository.js';
import { createSalesCatalogRepository } from '../../../src/modules/sales-shared/sales-catalog.repository.js';
import { createSalesQuotationsRepository } from '../../../src/modules/sales-quotations/sales-quotations.repository.js';
import { createSalesRepository } from '../../../src/modules/sales/sales.repository.js';
import { createVehiclesRepository } from '../../../src/modules/vehicles/vehicles.repository.js';

const COMPANY = 77;
/** Catálogos globales (no pertenecen a una empresa) y búsquedas por clave única global. */
const globalModels = new Set(['country', 'department', 'municipality', 'district', 'economicActivity', 'measurementUnit', 'user', 'permission']);

function recorder() {
  const calls = [];
  const resultFor = (method) => {
    if (['findMany', 'groupBy'].includes(method)) return [];
    if (['count'].includes(method)) return 0;
    if (['updateMany', 'deleteMany', 'createMany'].includes(method)) return { count: 1 };
    if (method === 'aggregate') return { _sum: {}, _count: 0 };
    if (['create', 'update', 'upsert'].includes(method)) return { id: 1, companyId: COMPANY };
    return null;
  };
  const model = (name) => new Proxy({}, {
    get: (_, method) => async (args) => {
      calls.push({ model: name, method, args });
      return resultFor(method);
    },
  });
  const client = new Proxy({}, {
    get: (_, key) => {
      if (key === '$queryRaw' || key === '$executeRaw') return async (strings, ...values) => {
        calls.push({ model: '$raw', method: key, sql: strings.join('?'), values });
        return [];
      };
      if (key === '$transaction') return async (fn) => (typeof fn === 'function' ? fn(client) : Promise.all(fn));
      if (typeof key === 'symbol' || key === 'then') return undefined;
      return model(key);
    },
  });
  return { client, calls };
}

/** ¿El objeto contiene `companyId: COMPANY` (o `company_id`) en algún nivel? */
function scoped(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return false;
  if (value.companyId === COMPANY || value.company_id === COMPANY) return true;
  if (value.id === COMPANY && depth === 0) return false;
  return Object.values(value).some((item) => scoped(item, depth + 1));
}

const query = { page: 1, pageSize: 10, sortBy: 'createdAt', sortOrder: 'asc', search: 'x' };
/** Ejecuta cada método con argumentos genéricos: (empresa, id, consulta/datos, …). */
async function exercise(repository) {
  const failures = [];
  for (const [name, fn] of Object.entries(repository)) {
    if (typeof fn !== 'function') continue;
    for (const args of [
      [COMPANY, query],
      [COMPANY, 5, { ...query, id: 5 }, { productId: 1 }],
      [COMPANY, [5], [5], 5],
    ]) {
      try { await fn.apply(repository, args); } catch (error) { failures.push(`${name}: ${error.message}`); }
    }
  }
  return failures;
}

const repositories = {
  customers: createCustomersRepository,
  employees: createEmployeesRepository,
  vehicles: createVehiclesRepository,
  priceLists: createPriceListsRepository,
  productPrices: createProductPricesRepository,
  pointsOfSale: createPointsOfSaleRepository,
  salesQuotations: createSalesQuotationsRepository,
  salesCatalog: createSalesCatalogRepository,
  sales: createSalesRepository,
  inventoryTransfers: createInventoryTransfersRepository,
};

describe('aislamiento entre empresas en repositorios v1.1', () => {
  for (const [label, factory] of Object.entries(repositories)) {
    it(`${label}: toda consulta va acotada por company_id`, async () => {
      const { client, calls } = recorder();
      await exercise(factory(client));
      expect(calls.length).toBeGreaterThan(0);
      const leaks = calls.filter((call) => {
        if (globalModels.has(call.model)) return false;
        if (call.model === '$raw') return !(/company_id\s*=\s*\?/i.test(call.sql) && call.values.includes(COMPANY));
        // La empresa misma se consulta por su propio id.
        if (call.model === 'company') return call.args?.where?.id !== COMPANY;
        const { args } = call;
        if (!args) return true;
        // Con argumentos genéricos, `create(data)` puede recibir un número: no es una llamada real.
        if (call.method.startsWith('create')) return typeof args.data === 'object' && !scoped(args.data);
        if (call.method === 'upsert') return !(scoped(args.where) && scoped(args.create));
        return !scoped(args.where);
      });
      expect(leaks.map((call) => `${call.model}.${call.method} ${JSON.stringify(call.args?.where ?? call.sql ?? call.args)}`)).toEqual([]);
    });
  }

  it('las ventas filtran el listado y el detalle por empresa', async () => {
    const { client, calls } = recorder();
    const repository = createSalesRepository(client);
    await repository.list(COMPANY, { ...query, status: 'DRAFT' });
    await repository.find(COMPANY, 9);
    expect(calls.filter((call) => call.model === 'sale').every((call) => call.args.where.companyId === COMPANY)).toBe(true);
  });
});
