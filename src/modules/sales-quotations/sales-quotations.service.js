import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { provisionSalesSettings } from '../sales-config/sales-settings.js';
import { calculateSalesDocument } from '../sales-shared/sales-calculator.js';
import {
  addDays, assertDocumentTypeAllowed, resolveLinePrice, suggestDocumentType, todayInElSalvador,
} from '../sales-shared/sales-rules.js';

const notFound = (resource) => new AppError({ code: errorCodes.notFound, message: `The requested ${resource} was not found.`, statusCode: 404 });
const invalid = (message, fields) => new AppError({ code: errorCodes.validation, message, details: fields ? { fields } : undefined, statusCode: 400 });
const conflict = (message) => new AppError({ code: errorCodes.conflict, message, statusCode: 409 });
const dateOnly = (text) => new Date(`${text}T00:00:00.000Z`);

/** Resumen auditable de una cotización (sin los objetos relacionados). */
const snapshot = (value) => value && {
  id: value.id, code: value.code, status: value.status, customerId: value.customerId, branchId: value.branchId,
  priceListId: value.priceListId, intendedDocumentType: value.intendedDocumentType,
  validUntil: value.validUntil, total: value.total?.toString(), lines: value.details?.length,
};

export function createSalesQuotationsService({
  repository, catalogRepository, entityChangeService, runInTransaction,
  generateCode = generateBusinessCode, today = () => todayInElSalvador(), loadSettings = provisionSalesSettings,
}) {
  const record = (companyId, oldValue, newValue, context, metadata, client) => entityChangeService?.record({
    schemaName: entitySchemas.companies, entityType: entityTypes.salesQuotation, entityId: newValue?.id ?? oldValue.id, companyId,
    operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
    context, oldValues: snapshot(oldValue), newValues: snapshot(newValue), metadata,
  }, client);
  async function get(companyId, id, client) {
    const item = await repository.find(companyId, id, client);
    if (!item) throw notFound('sales quotation');
    return item;
  }

  /**
   * Valida cliente, sucursal, lista, vendedor y líneas; resuelve precios (RN-VEN-012) y
   * calcula totales (§6.13.6). Devuelve los datos de cabecera y las líneas a guardar.
   */
  async function prepare(companyId, header, lines, { canOverride }, client) {
    const [customer, branch, settings] = await Promise.all([
      repository.findCustomer(companyId, header.customerId, client),
      repository.findBranch(companyId, header.branchId, client),
      loadSettings(client, companyId),
    ]);
    if (!customer) throw notFound('customer');
    if (!customer.isActive) throw invalid('An inactive customer cannot be used in new quotations (RN-CLI-004).', ['customerId']);
    if (!branch || branch.status !== 'ACTIVE') throw invalid('An active branch is required.', ['branchId']);
    const priceListId = header.priceListId ?? customer.priceListId ?? (await repository.findDefaultPriceList(companyId, client))?.id;
    const priceList = priceListId ? await repository.findPriceList(companyId, priceListId, client) : null;
    if (!priceList || !priceList.isActive) throw invalid('An active price list is required.', ['priceListId']);
    if (header.sellerEmployeeId) {
      const seller = await repository.findSeller(companyId, header.sellerEmployeeId, client);
      if (!seller || !seller.isActive) throw invalid('An active seller is required.', ['sellerEmployeeId']);
    }
    const documentType = header.intendedDocumentType ?? suggestDocumentType(customer);
    assertDocumentTypeAllowed(documentType, customer);
    const paymentCondition = header.paymentCondition ?? customer.defaultPaymentCondition;
    const creditDays = paymentCondition === 'CREDIT' ? (header.creditDays ?? customer.creditDays) : 0;
    if (paymentCondition === 'CREDIT' && !(creditDays > 0)) throw invalid('Credit quotations require credit days.', ['creditDays']);
    const quotationDate = header.quotationDate ? dateOnly(header.quotationDate) : today();
    const validUntil = header.validUntil ? dateOnly(header.validUntil) : addDays(quotationDate, settings.quotationValidityDays);
    if (validUntil < quotationDate) throw invalid('The validity date cannot precede the quotation date.', ['validUntil']);

    const productIds = [...new Set(lines.map((line) => line.productId))];
    const products = new Map((await repository.findProducts(companyId, productIds, client)).map((item) => [item.id, item]));
    const prices = await catalogRepository.applicablePrices(companyId, priceList.id, productIds, client);
    const resolved = lines.map((line, index) => {
      const product = products.get(line.productId);
      if (!product) throw invalid(`Line ${index + 1}: the product does not exist.`, [`details.${index}.productId`]);
      if (!product.isActive) throw invalid(`Line ${index + 1}: ${product.internalCode} is inactive.`, [`details.${index}.productId`]);
      const price = resolveLinePrice({
        applicable: prices.get(product.id) ?? null, requestedUnitPrice: line.unitPrice,
        discountPercent: line.discountPercent, canOverride, productLabel: product.internalCode,
      });
      return {
        lineNumber: index + 1, productId: product.id, saleUnitId: product.saleUnitId,
        quantity: line.quantity, discountPercent: line.discountPercent ?? 0,
        taxClassification: line.taxClassification ?? (customer.isVatExempt ? 'EXEMPT' : 'TAXED'),
        notes: line.notes ?? null, ...price,
      };
    });
    const { lines: computed, totals } = calculateSalesDocument({ lines: resolved, documentType, vatRate: settings.vatRate, settings, customer });
    return {
      header: {
        branchId: header.branchId, customerId: customer.id, priceListId: priceList.id,
        sellerEmployeeId: header.sellerEmployeeId ?? null, quotationDate, validUntil,
        intendedDocumentType: documentType, paymentCondition, creditDays, vatRate: settings.vatRate,
        notes: header.notes ?? null, ...totals,
      },
      details: computed.map(({ gross: _gross, ...line }) => line),
      overriddenLines: computed.filter((line) => line.priceOverridden).map((line) => line.lineNumber),
    };
  }

  async function transition(companyId, id, { expectedUpdatedAt, reason }, context, from, data, message) {
    await repository.expireOverdue(companyId, today());
    const existing = await get(companyId, id);
    if (!from.includes(existing.status)) throw conflict(message);
    return runInTransaction(async (client) => {
      const result = await repository.transition(companyId, id, new Date(expectedUpdatedAt), from, data(context, reason), client);
      if (result.count !== 1) throw concurrencyConflict('sales quotation', existing.updatedAt);
      const updated = await get(companyId, id, client);
      await record(companyId, existing, updated, context, { reason: updated.status }, client);
      return updated;
    });
  }

  return {
    async list(companyId, query) {
      await repository.expireOverdue(companyId, today());
      const result = await repository.list(companyId, query);
      return { quotations: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    async get(companyId, id) {
      await repository.expireOverdue(companyId, today());
      return get(companyId, id);
    },
    productOptions(companyId, query) {
      return catalogRepository.productOptions(companyId, query);
    },
    create(companyId, { details, ...header }, context, options) {
      return runInTransaction(async (client) => {
        const prepared = await prepare(companyId, header, details, options, client);
        const code = await generateCode(client, businessCodeEntities.salesQuotation, { companyId });
        const created = await repository.create({ companyId, code, ...prepared.header, createdByUserId: context.actorUserId }, prepared.details, client);
        await record(companyId, null, created, context, { overriddenLines: prepared.overriddenLines }, client);
        return created;
      });
    },
    async update(companyId, id, { expectedUpdatedAt, details, ...changes }, context, options) {
      const existing = await get(companyId, id);
      if (existing.status !== 'DRAFT') throw conflict('Only draft quotations can be edited.');
      const toDate = (value) => value.toISOString().slice(0, 10);
      const header = {
        branchId: existing.branchId, customerId: existing.customerId, priceListId: existing.priceListId,
        sellerEmployeeId: existing.sellerEmployeeId, quotationDate: toDate(existing.quotationDate),
        validUntil: toDate(existing.validUntil), intendedDocumentType: existing.intendedDocumentType,
        paymentCondition: existing.paymentCondition, creditDays: existing.creditDays, notes: existing.notes,
        ...changes,
      };
      // Al cambiar de cliente se vuelve a proponer la lista y el documento según el cliente nuevo.
      if (changes.customerId && changes.customerId !== existing.customerId) {
        if (changes.priceListId === undefined) delete header.priceListId;
        if (changes.intendedDocumentType === undefined) delete header.intendedDocumentType;
      }
      const lines = details ?? existing.details.map((line) => ({
        productId: line.productId, quantity: line.quantity, discountPercent: line.discountPercent,
        unitPrice: line.unitPrice, taxClassification: line.taxClassification, notes: line.notes,
      }));
      return runInTransaction(async (client) => {
        const prepared = await prepare(companyId, header, lines, options, client);
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), prepared.header, prepared.details, client);
        if (!updated) throw concurrencyConflict('sales quotation', existing.updatedAt);
        await record(companyId, existing, updated, context, { overriddenLines: prepared.overriddenLines }, client);
        return updated;
      });
    },
    async issue(companyId, id, body, context) {
      const existing = await get(companyId, id);
      if (existing.status === 'DRAFT') {
        if (!existing.customer.isActive) throw invalid('An inactive customer cannot receive quotations.', ['customerId']);
        assertDocumentTypeAllowed(existing.intendedDocumentType, existing.customer);
        if (existing.validUntil < today()) throw invalid('The validity date has already passed. Update it before issuing.', ['validUntil']);
      }
      return transition(companyId, id, body, context, ['DRAFT'], (ctx) => ({ status: 'ISSUED', issuedAt: new Date(), issuedByUserId: ctx.actorUserId }), 'Only draft quotations can be issued.');
    },
    accept(companyId, id, body, context) {
      return transition(companyId, id, body, context, ['ISSUED'], (ctx) => ({ status: 'ACCEPTED', acceptedAt: new Date(), acceptedByUserId: ctx.actorUserId }), 'Only issued and valid quotations can be accepted.');
    },
    reject(companyId, id, body, context) {
      return transition(companyId, id, body, context, ['ISSUED', 'ACCEPTED'], (ctx, reason) => ({ status: 'REJECTED', rejectedAt: new Date(), rejectedByUserId: ctx.actorUserId, rejectionReason: reason }), 'Only issued or accepted quotations can be rejected.');
    },
    cancel(companyId, id, body, context) {
      return transition(companyId, id, body, context, ['DRAFT', 'ISSUED', 'ACCEPTED'], (ctx, reason) => ({ status: 'CANCELLED', cancelledAt: new Date(), cancelledByUserId: ctx.actorUserId, cancellationReason: reason }), 'This quotation can no longer be cancelled.');
    },
    async pdfData(companyId, id) {
      const quotation = await this.get(companyId, id);
      return { quotation, company: await repository.findCompany(companyId) };
    },
  };
}
