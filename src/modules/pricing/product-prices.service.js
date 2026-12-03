import { Prisma } from '@prisma/client';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { productPriceSnapshot } from '../entity-changes/entity-change.snapshots.js';

const d = (value) => new Prisma.Decimal(value ?? 0);
const price = (value, decimals = 6) => d(value).toDecimalPlaces(decimals, Prisma.Decimal.ROUND_HALF_UP);
const notFound = (resource) => new AppError({ code: errorCodes.notFound, message: `The requested ${resource} was not found.`, statusCode: 404 });
const invalid = (message, fields, details = {}) => new AppError({ code: errorCodes.validation, message, details: { ...(fields ? { fields } : {}), ...details }, statusCode: 400 });
const conflict = (message) => new AppError({ code: errorCodes.conflict, message, statusCode: 409 });

/** Margen sobre el costo (RN §6.12.3): (precio − costo) / costo × 100; nulo sin costo. */
export function marginPercent(unitPrice, cost) {
  const base = d(cost);
  if (base.lessThanOrEqualTo(0)) return null;
  return d(unitPrice).minus(base).dividedBy(base).times(100).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
}

export function createProductPricesService({ repository, entityChangeService, runInTransaction, minimumMarginPercent: configuredMinimum = async () => undefined }) {
  const record = (companyId, oldValue, newValue, context, metadata, client) => entityChangeService?.record({
    schemaName: entitySchemas.companies, entityType: entityTypes.productPrice, entityId: newValue?.id ?? oldValue.id, companyId,
    operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
    context, oldValues: productPriceSnapshot(oldValue), newValues: productPriceSnapshot(newValue), metadata,
  }, client);
  async function activeList(companyId, priceListId, client) {
    const list = await repository.findPriceList(companyId, priceListId, client);
    if (!list) throw notFound('price list');
    if (!list.isActive) throw invalid('An active price list is required.', ['priceListId']);
    return list;
  }
  async function get(companyId, id, client) {
    const item = await repository.find(companyId, id, client);
    if (!item) throw notFound('product price');
    return item;
  }
  /** Construye los datos de una propuesta validando RN-PRE-002. */
  function proposal({ companyId, priceListId, productId, unitPrice, minUnitPrice, cost, confirmBelowCost, notes, userId }) {
    const value = price(unitPrice);
    const minimum = price(minUnitPrice ?? unitPrice);
    if (value.lessThan(0) || minimum.lessThan(0)) throw invalid('Prices cannot be negative.', ['unitPrice']);
    if (minimum.greaterThan(value)) throw invalid('The minimum price cannot exceed the price.', ['minUnitPrice']);
    const belowCost = d(cost).greaterThan(0) && value.lessThan(d(cost));
    if (belowCost && !confirmBelowCost)
      throw invalid('The price is below the current average cost. Confirm it explicitly to continue.', ['confirmBelowCost'], { reason: 'BELOW_COST', averageCost: d(cost).toString() });
    return {
      companyId, priceListId, productId, unitPrice: value, minUnitPrice: minimum,
      referenceCost: price(cost), marginPercent: marginPercent(value, cost),
      belowCostConfirmed: belowCost, status: 'PENDING_APPROVAL', notes: notes ?? null, requestedByUserId: userId,
    };
  }
  async function approveOne(companyId, id, expectedUpdatedAt, context, client) {
    const existing = await get(companyId, id, client);
    if (existing.status !== 'PENDING_APPROVAL') throw conflict('Only a pending price proposal can be approved.');
    await activeList(companyId, existing.priceListId, client);
    await repository.lockListProduct(companyId, existing.priceListId, existing.productId, client);
    const at = new Date();
    await repository.supersedeApproved(companyId, existing.priceListId, existing.productId, at, client);
    const result = await repository.transition(companyId, id, new Date(expectedUpdatedAt), {
      status: 'APPROVED', validFrom: at, approvedAt: at, approvedByUserId: context.actorUserId,
    }, client);
    if (result.count !== 1) throw concurrencyConflict('product price', existing.updatedAt);
    const updated = await get(companyId, id, client);
    await record(companyId, existing, updated, context, { reason: 'APPROVED', belowCostConfirmed: existing.belowCostConfirmed }, client);
    return updated;
  }
  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { prices: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    get: (companyId, id) => get(companyId, id),
    /** Pantalla de precios: producto, costo, precio vigente, propuesta y alertas de margen (RN-PRE-003). */
    async catalog(companyId, query) {
      await activeList(companyId, query.priceListId);
      const products = await repository.findProducts(companyId, query);
      const open = await repository.findOpenPrices(companyId, query.priceListId, null);
      const current = new Map(open.filter((x) => x.status === 'APPROVED').map((x) => [x.productId, x]));
      const pending = new Map(open.filter((x) => x.status === 'PENDING_APPROVAL').map((x) => [x.productId, x]));
      // RN-PRE-003: margen mínimo de sales_settings, salvo que la consulta indique otro.
      const minimum = query.minimumMarginPercent ?? await configuredMinimum(companyId);
      const rows = products.map(({ inventoryCostAverages, ...product }) => {
        const cost = inventoryCostAverages[0]?.averageUnitCost ?? null;
        const approved = current.get(product.id) ?? null;
        const currentMargin = approved ? marginPercent(approved.unitPrice, cost) : null;
        return {
          product,
          averageCost: cost,
          currentPrice: approved,
          currentMarginPercent: currentMargin,
          pendingPrice: pending.get(product.id) ?? null,
          isBelowCost: Boolean(approved && cost && d(approved.unitPrice).lessThan(d(cost))),
          isBelowMinimum: Boolean(approved && minimum !== undefined && currentMargin !== null && currentMargin.lessThan(minimum)),
        };
      }).filter((row) => (!query.onlyBelowMinimum || row.isBelowMinimum || row.isBelowCost)
        && (!query.onlyWithoutPrice || !row.currentPrice)
        && (!query.onlyPending || row.pendingPrice));
      const start = (query.page - 1) * query.pageSize;
      return {
        rows: rows.slice(start, start + query.pageSize),
        pagination: paginationMeta({ page: query.page, pageSize: query.pageSize, total: rows.length }),
        summary: {
          minimumMarginPercent: minimum ?? null,
          products: products.length,
          withoutPrice: products.length - current.size,
          pending: pending.size,
          belowMinimum: rows.filter((row) => row.isBelowMinimum || row.isBelowCost).length,
        },
      };
    },
    propose(companyId, data, context) {
      return runInTransaction(async (client) => {
        await activeList(companyId, data.priceListId, client);
        const product = await repository.findProduct(companyId, data.productId, client);
        if (!product) throw notFound('product');
        if (!product.isActive) throw invalid('An active product is required.', ['productId']);
        await repository.lockListProduct(companyId, data.priceListId, data.productId, client);
        if (await repository.findPending(companyId, data.priceListId, data.productId, client))
          throw conflict('The product already has a pending price proposal in this list.');
        const cost = await repository.averageCost(companyId, data.productId, client);
        const created = await repository.create(proposal({ ...data, companyId, cost, userId: context.actorUserId }), client);
        await record(companyId, null, created, context, { reason: 'PROPOSED' }, client);
        return created;
      });
    },
    /** RN-PRE-005: propuesta masiva por categoría, marca o lista completa. */
    bulkPropose(companyId, data, context) {
      return runInTransaction(async (client) => {
        await activeList(companyId, data.priceListId, client);
        const products = await repository.findProducts(companyId, data, client);
        if (products.length > 2000) throw invalid('Narrow the selection: at most 2000 products per bulk proposal.');
        const open = await repository.findOpenPrices(companyId, data.priceListId, products.map((x) => x.id), client);
        const current = new Map(open.filter((x) => x.status === 'APPROVED').map((x) => [x.productId, x]));
        const pending = new Set(open.filter((x) => x.status === 'PENDING_APPROVAL').map((x) => x.productId));
        const rows = [];
        const skipped = [];
        const factor = d(data.percent).dividedBy(100).plus(1);
        for (const product of products) {
          const cost = product.inventoryCostAverages[0]?.averageUnitCost ?? null;
          const skip = (reason) => skipped.push({ productId: product.id, internalCode: product.internalCode, reason });
          if (pending.has(product.id)) { skip('PENDING_EXISTS'); continue; }
          const base = data.basis === 'COST' ? cost : current.get(product.id)?.unitPrice;
          if (!base || d(base).lessThanOrEqualTo(0)) { skip(data.basis === 'COST' ? 'NO_COST' : 'NO_CURRENT_PRICE'); continue; }
          const unitPrice = price(d(base).times(factor), data.decimals);
          const minUnitPrice = price(unitPrice.times(d(100).minus(data.minPriceDiscountPercent)).dividedBy(100), data.decimals);
          try {
            rows.push(proposal({ companyId, priceListId: data.priceListId, productId: product.id, unitPrice, minUnitPrice, cost, confirmBelowCost: data.confirmBelowCost, notes: data.notes, userId: context.actorUserId }));
          } catch (error) {
            if (error.details?.reason === 'BELOW_COST') skip('BELOW_COST'); else throw error;
          }
        }
        if (rows.length) await repository.createMany(rows, client);
        await entityChangeService?.record({
          schemaName: entitySchemas.companies, entityType: entityTypes.productPrice, entityId: data.priceListId, companyId,
          operation: entityChangeOperations.create, context, oldValues: null,
          newValues: { priceListId: data.priceListId, basis: data.basis, percent: data.percent, created: rows.length },
          metadata: { reason: 'BULK_PROPOSED', categoryId: data.categoryId ?? null, brandId: data.brandId ?? null, skipped: skipped.length },
        }, client);
        return { created: rows.length, skipped };
      });
    },
    approve(companyId, id, { expectedUpdatedAt }, context) {
      return runInTransaction((client) => approveOne(companyId, id, expectedUpdatedAt, context, client));
    },
    bulkApprove(companyId, { items }, context) {
      return runInTransaction(async (client) => {
        const approved = [];
        for (const item of items) approved.push(await approveOne(companyId, item.id, item.expectedUpdatedAt, context, client));
        return { approved: approved.length };
      });
    },
    async reject(companyId, id, { expectedUpdatedAt, reason }, context) {
      const existing = await get(companyId, id);
      if (existing.status !== 'PENDING_APPROVAL') throw conflict('Only a pending price proposal can be rejected.');
      return runInTransaction(async (client) => {
        const result = await repository.transition(companyId, id, new Date(expectedUpdatedAt), {
          status: 'REJECTED', rejectionReason: reason, rejectedAt: new Date(), rejectedByUserId: context.actorUserId,
        }, client);
        if (result.count !== 1) throw concurrencyConflict('product price', existing.updatedAt);
        const updated = await get(companyId, id, client);
        await record(companyId, existing, updated, context, { reason: 'REJECTED' }, client);
        return updated;
      });
    },
  };
}
