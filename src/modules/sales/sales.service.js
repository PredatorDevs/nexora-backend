import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { driverAvailabilityError } from '../employees/employees.service.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { buildControlNumber, reserveDocumentNumber } from '../sales-config/sales-documents.js';
import { provisionSalesSettings } from '../sales-config/sales-settings.js';
import { amountInWords } from '../sales-shared/amount-in-words.js';
import { calculateSalesDocument } from '../sales-shared/sales-calculator.js';
import {
  addDays, assertDocumentTypeAllowed, resolveLinePrice, suggestDocumentType, todayInElSalvador,
} from '../sales-shared/sales-rules.js';
import { createSaleInventory } from './sale-inventory.js';

const d = (value) => new Prisma.Decimal(value ?? 0);
const notFound = (resource) => new AppError({ code: errorCodes.notFound, message: `The requested ${resource} was not found.`, statusCode: 404 });
const invalid = (message, fields, details = {}) => new AppError({ code: errorCodes.validation, message, details: { ...(fields ? { fields } : {}), ...details }, statusCode: 400 });
const conflict = (message) => new AppError({ code: errorCodes.conflict, message, statusCode: 409 });

/** Catálogo MH de formas de pago (CAT-017). */
export const mhPaymentCodes = Object.freeze({
  CASH: '01', DEBIT_CARD: '02', CREDIT_CARD: '03', CHECK: '04', TRANSFER: '05', ELECTRONIC_MONEY: '08', OTHER: '99',
});

/** Datos fiscales del receptor congelados al emitir (§6.13.3 customer_snapshot). */
export function customerSnapshot(customer) {
  return {
    code: customer.code, legalName: customer.legalName, commercialName: customer.commercialName ?? null,
    documentType: customer.documentType ?? null, documentNumber: customer.documentNumber ?? null, nrc: customer.nrc ?? null,
    taxpayerType: customer.taxpayerType ?? null, economicActivity: customer.economicActivity ?? null,
    address: [customer.addressLine, customer.district?.name, customer.municipality?.name, customer.department?.name, customer.country?.name].filter(Boolean).join(', '),
    country: customer.country?.name ?? null, email: customer.email ?? null, phone: customer.phone ?? null,
  };
}

const snapshot = (value) => value && {
  id: value.id, code: value.code, status: value.status, documentType: value.documentType,
  documentNumber: value.documentNumber?.toString() ?? null, dteControlNumber: value.dteControlNumber ?? null,
  customerId: value.customerId, total: value.total?.toString(), costTotal: value.costTotal?.toString(), lines: value.details?.length,
};
const sameLine = (a, b) => a.productId === b.productId && d(a.unitPrice ?? -1).equals(d(b.unitPrice)) && d(a.discountPercent ?? 0).equals(d(b.discountPercent));

export function createSalesService({
  repository, catalogRepository, quotationsRepository, entityChangeService, runInTransaction,
  generateCode = generateBusinessCode, loadSettings = provisionSalesSettings, today = () => todayInElSalvador(),
  reserveNumber = reserveDocumentNumber, newUuid = randomUUID,
}) {
  const inventory = createSaleInventory(repository);
  const record = (companyId, oldValue, newValue, context, metadata, client) => entityChangeService?.record({
    schemaName: entitySchemas.companies, entityType: entityTypes.sale, entityId: newValue?.id ?? oldValue.id, companyId,
    operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
    context, oldValues: snapshot(oldValue), newValues: snapshot(newValue), metadata,
  }, client);
  async function get(companyId, id, client) {
    const item = await repository.find(companyId, id, client);
    if (!item) throw notFound('sale');
    return item;
  }
  async function locked(companyId, id, expectedUpdatedAt, client) {
    const sale = await repository.lock(companyId, id, client);
    if (!sale) throw notFound('sale');
    if (sale.updatedAt.toISOString() !== new Date(expectedUpdatedAt).toISOString()) throw concurrencyConflict('sale', sale.updatedAt);
    return sale;
  }

  /**
   * Valida cabecera y líneas y calcula totales. `trusted` (línea interna) conserva el
   * precio ya autorizado en la cotización o en el borrador sin volver a exigir el permiso.
   */
  async function prepare(companyId, header, lines, { canOverride }, client) {
    const [customer, pointOfSale, settings] = await Promise.all([
      repository.findCustomer(companyId, header.customerId, client),
      repository.findPointOfSale(companyId, header.pointOfSaleId, client),
      loadSettings(client, companyId),
    ]);
    if (!customer) throw notFound('customer');
    if (!customer.isActive) throw invalid('An inactive customer cannot be used in new sales (RN-CLI-004).', ['customerId']);
    if (!pointOfSale || !pointOfSale.isActive || pointOfSale.branch.status !== 'ACTIVE') throw invalid('An active point of sale is required.', ['pointOfSaleId']);
    const priceListId = header.priceListId ?? customer.priceListId ?? (await repository.findDefaultPriceList(companyId, client))?.id;
    const priceList = priceListId ? await repository.findPriceList(companyId, priceListId, client) : null;
    if (!priceList || !priceList.isActive) throw invalid('An active price list is required.', ['priceListId']);
    if (header.sellerEmployeeId) {
      const seller = await repository.findSeller(companyId, header.sellerEmployeeId, client);
      if (!seller || !seller.isActive) throw invalid('An active seller is required.', ['sellerEmployeeId']);
    }
    const documentType = header.documentType ?? suggestDocumentType(customer);
    assertDocumentTypeAllowed(documentType, customer);
    const paymentCondition = header.paymentCondition ?? customer.defaultPaymentCondition ?? 'CASH';
    const creditDays = paymentCondition === 'CREDIT' ? (header.creditDays ?? customer.creditDays) : 0;
    if (paymentCondition === 'CREDIT' && !(creditDays > 0)) throw invalid('Credit sales require credit days.', ['creditDays']);
    if (paymentCondition === 'CREDIT' && customer.isFinalConsumer) throw invalid('The generic final consumer cannot buy on credit.', ['paymentCondition']);

    const productIds = [...new Set(lines.map((line) => line.productId))];
    const products = new Map((await repository.findProducts(companyId, productIds, client)).map((item) => [item.id, item]));
    const prices = await catalogRepository.applicablePrices(companyId, priceList.id, productIds, client);
    const resolved = lines.map((line, index) => {
      const product = products.get(line.productId);
      if (!product) throw invalid(`Line ${index + 1}: the product does not exist.`, [`details.${index}.productId`]);
      if (!product.isActive) throw invalid(`Line ${index + 1}: ${product.internalCode} is inactive.`, [`details.${index}.productId`]);
      const price = line.trusted
        ? { unitPrice: d(line.unitPrice), listUnitPrice: line.trusted.listUnitPrice, minUnitPrice: line.trusted.minUnitPrice, priceOverridden: line.trusted.priceSource === 'MANUAL' }
        : resolveLinePrice({
          applicable: prices.get(product.id) ?? null, requestedUnitPrice: line.unitPrice,
          discountPercent: line.discountPercent, canOverride, productLabel: product.internalCode,
        });
      return {
        lineNumber: index + 1, productId: product.id, saleUnitId: product.saleUnitId, description: product.name.slice(0, 255),
        quantity: line.quantity, discountPercent: line.discountPercent ?? 0,
        taxClassification: line.taxClassification ?? (customer.isVatExempt ? 'EXEMPT' : 'TAXED'),
        notes: line.notes ?? null, ...price,
      };
    });
    const { lines: computed, totals } = calculateSalesDocument({ lines: resolved, documentType, vatRate: settings.vatRate, settings, customer });
    return {
      header: {
        pointOfSaleId: pointOfSale.id, branchId: pointOfSale.branchId, customerId: customer.id, priceListId: priceList.id,
        sellerEmployeeId: header.sellerEmployeeId ?? null, documentType, paymentCondition, creditDays,
        deliveryMode: header.deliveryMode ?? 'IMMEDIATE', receiverName: header.receiverName ?? null,
        receiverDocument: header.receiverDocument ?? null, vatRate: settings.vatRate, notes: header.notes ?? null, ...totals,
      },
      details: computed.map(({ gross: _gross, priceOverridden, ...line }) => ({ ...line, priceSource: priceOverridden ? 'MANUAL' : 'LIST' })),
      overriddenLines: computed.filter((line) => line.priceOverridden).map((line) => line.lineNumber),
    };
  }

  /** Normaliza las líneas de entrega: todas las pendientes si no se indican (entrega total). */
  function deliveryLines(sale, requested) {
    const byId = new Map(sale.details.map((detail) => [detail.id, detail]));
    const lines = requested?.length
      ? requested.map((line) => {
        const detail = byId.get(line.saleDetailId);
        if (!detail) throw invalid('A delivery line does not belong to this sale.', ['lines']);
        return { detail, quantity: d(line.quantity), allocations: line.allocations };
      })
      : sale.details.map((detail) => ({ detail, quantity: d(detail.quantity).minus(detail.quantityDelivered) })).filter((line) => line.quantity.greaterThan(0));
    if (!lines.length) throw conflict('There is nothing pending to deliver.');
    const seen = new Set();
    for (const line of lines) {
      if (seen.has(line.detail.id)) throw invalid('Each sale line can appear once per delivery.', ['lines']);
      seen.add(line.detail.id);
      const pending = d(line.detail.quantity).minus(line.detail.quantityDelivered);
      if (line.quantity.greaterThan(pending)) throw invalid(`Line ${line.detail.lineNumber}: only ${pending.toString()} pending to deliver.`, ['lines']);
    }
    return lines;
  }

  async function validateDelivery(companyId, sale, input, client) {
    const warehouseId = input.warehouseId ?? sale.pointOfSale.defaultWarehouseId;
    const warehouse = await repository.findWarehouse(companyId, warehouseId, client);
    if (!warehouse || !warehouse.isActive) throw invalid('An active warehouse is required.', ['warehouseId']);
    if (warehouse.branchId !== sale.branchId) throw invalid('Deliveries can only use warehouses of the sale branch (RN-VEN-001).', ['warehouseId']);
    if (input.deliveryType === 'DISPATCH') {
      if (!input.vehicleId || !input.driverEmployeeId) throw invalid('Dispatch deliveries require a vehicle and a driver.', ['vehicleId', 'driverEmployeeId']);
      const [vehicle, driver] = await Promise.all([
        repository.findVehicle(companyId, input.vehicleId, client), repository.findDriver(companyId, input.driverEmployeeId, client),
      ]);
      if (!vehicle || !vehicle.isActive) throw invalid('An active vehicle is required.', ['vehicleId']);
      const problem = driverAvailabilityError(driver);
      if (problem) throw invalid(problem, ['driverEmployeeId']);
    }
    return {
      warehouseId, deliveryType: input.deliveryType ?? 'PICKUP',
      vehicleId: input.deliveryType === 'DISPATCH' ? input.vehicleId : null,
      driverEmployeeId: input.deliveryType === 'DISPATCH' ? input.driverEmployeeId : null,
      receivedByName: input.receivedByName, receivedByDocument: input.receivedByDocument, notes: input.notes,
    };
  }

  async function postDelivery(companyId, sale, input, context, client) {
    const options = await validateDelivery(companyId, sale, input, client);
    const lines = deliveryLines(sale, input.lines);
    const code = await generateCode(client, businessCodeEntities.saleDelivery, { companyId });
    return inventory.deliver(companyId, sale, { ...options, code }, lines, context, client);
  }

  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { sales: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    get: (companyId, id) => get(companyId, id),
    async productOptions(companyId, { pointOfSaleId, ...query }) {
      const pointOfSale = pointOfSaleId ? await repository.findPointOfSale(companyId, pointOfSaleId) : null;
      return catalogRepository.productOptions(companyId, { ...query, branchId: pointOfSale?.branchId });
    },
    create(companyId, { details, ...header }, context, options) {
      return runInTransaction(async (client) => {
        const prepared = await prepare(companyId, header, details, options, client);
        const code = await generateCode(client, businessCodeEntities.sale, { companyId });
        const created = await repository.create({ companyId, code, ...prepared.header, createdByUserId: context.actorUserId }, prepared.details, client);
        await record(companyId, null, created, context, { overriddenLines: prepared.overriddenLines }, client);
        return created;
      });
    },
    async update(companyId, id, { expectedUpdatedAt, details, ...changes }, context, options) {
      const existing = await get(companyId, id);
      if (existing.status !== 'DRAFT') throw conflict('Only draft sales can be edited (RN-VEN-006).');
      const header = {
        pointOfSaleId: existing.pointOfSaleId, customerId: existing.customerId, priceListId: existing.priceListId,
        sellerEmployeeId: existing.sellerEmployeeId, documentType: existing.documentType, paymentCondition: existing.paymentCondition,
        creditDays: existing.creditDays, deliveryMode: existing.deliveryMode, receiverName: existing.receiverName,
        receiverDocument: existing.receiverDocument, notes: existing.notes, ...changes,
      };
      if (changes.customerId && changes.customerId !== existing.customerId) {
        if (changes.priceListId === undefined) delete header.priceListId;
        if (changes.documentType === undefined) delete header.documentType;
        if (changes.paymentCondition === undefined) delete header.paymentCondition;
      }
      const trust = (line) => {
        const stored = existing.details.find((item) => sameLine(line, item));
        return stored && header.priceListId === existing.priceListId
          ? { ...line, unitPrice: stored.unitPrice, trusted: { listUnitPrice: stored.listUnitPrice, minUnitPrice: stored.minUnitPrice, priceSource: stored.priceSource } }
          : line;
      };
      const lines = (details ?? existing.details.map((line) => ({
        productId: line.productId, quantity: line.quantity, discountPercent: line.discountPercent,
        unitPrice: line.unitPrice, taxClassification: line.taxClassification, notes: line.notes,
      }))).map(trust);
      return runInTransaction(async (client) => {
        const prepared = await prepare(companyId, header, lines, options, client);
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), prepared.header, prepared.details, client);
        if (!updated) throw concurrencyConflict('sale', existing.updatedAt);
        await record(companyId, existing, updated, context, { overriddenLines: prepared.overriddenLines }, client);
        return updated;
      });
    },

    /** RN-VEN-014: una cotización ISSUED/ACCEPTED (o EXPIRED, con precios vigentes) se convierte una sola vez. */
    async convertQuotation(companyId, quotationId, input, context, options) {
      await quotationsRepository.expireOverdue(companyId, today());
      const quotation = await quotationsRepository.find(companyId, quotationId);
      if (!quotation) throw notFound('sales quotation');
      const from = ['ISSUED', 'ACCEPTED', 'EXPIRED'];
      if (!from.includes(quotation.status)) throw conflict('Only issued, accepted, or expired quotations can be converted.');
      const expired = quotation.status === 'EXPIRED';
      const lines = quotation.details.map((line) => ({
        productId: line.productId, quantity: line.quantity, discountPercent: line.discountPercent,
        taxClassification: line.taxClassification, notes: line.notes,
        ...(expired ? {} : {
          unitPrice: line.unitPrice,
          trusted: { listUnitPrice: line.listUnitPrice, minUnitPrice: line.minUnitPrice, priceSource: line.priceOverridden ? 'MANUAL' : 'LIST' },
        }),
      }));
      return runInTransaction(async (client) => {
        const pointOfSale = await repository.findPointOfSale(companyId, input.pointOfSaleId, client);
        if (pointOfSale && pointOfSale.branchId !== quotation.branchId) throw invalid('The point of sale must belong to the quotation branch.', ['pointOfSaleId']);
        const prepared = await prepare(companyId, {
          pointOfSaleId: input.pointOfSaleId, customerId: quotation.customerId, priceListId: quotation.priceListId,
          sellerEmployeeId: quotation.sellerEmployeeId, documentType: input.documentType ?? quotation.intendedDocumentType,
          paymentCondition: quotation.paymentCondition, creditDays: quotation.creditDays, deliveryMode: input.deliveryMode, notes: quotation.notes,
        }, lines, options, client);
        const code = await generateCode(client, businessCodeEntities.sale, { companyId });
        const created = await repository.create({ companyId, code, ...prepared.header, salesQuotationId: quotation.id, createdByUserId: context.actorUserId }, prepared.details, client);
        const marked = await repository.markQuotationConverted(companyId, quotation.id, created.id, from, client);
        if (marked.count !== 1) throw conflict('The quotation was already converted.');
        await record(companyId, null, created, context, { fromQuotation: quotation.code, repriced: expired }, client);
        return created;
      });
    },

    /** RN-VEN-004/006/013 y pagos; con entrega inmediata entrega todo en la misma transacción (RN-VEN-007). */
    confirm(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const sale = await locked(companyId, id, input.expectedUpdatedAt, client);
        if (sale.status !== 'DRAFT') throw conflict('Only draft sales can be confirmed.');
        const customer = sale.customer;
        if (!customer.isActive) throw invalid('An inactive customer cannot receive sales (RN-CLI-004).', ['customerId']);
        assertDocumentTypeAllowed(sale.documentType, customer);
        const pointOfSale = await repository.findPointOfSale(companyId, sale.pointOfSaleId, client);
        if (!pointOfSale?.isActive) throw invalid('The point of sale is inactive.', ['pointOfSaleId']);
        const settings = await loadSettings(client, companyId);
        const receiverName = input.receiverName ?? sale.receiverName;
        const receiverDocument = input.receiverDocument ?? sale.receiverDocument;
        if (sale.documentType === 'FCF' && d(sale.total).greaterThanOrEqualTo(settings.finalConsumerIdThreshold)) {
          const identified = customer.isFinalConsumer ? receiverName && receiverDocument : customer.documentNumber;
          if (!identified) throw invalid('This invoice requires the receiver name and identity document (RN-VEN-004).', ['receiverName', 'receiverDocument'], { reason: 'RECEIVER_ID_REQUIRED' });
        }
        if (!settings.allowSaleBelowCost) {
          const costs = await repository.averageCosts(companyId, sale.details.map((line) => line.productId), client);
          const below = sale.details.filter((line) => {
            const cost = costs.get(line.productId);
            return cost && d(cost).greaterThan(0) && d(line.lineSubtotal).dividedBy(line.quantity).lessThan(d(cost));
          });
          if (below.length) throw invalid(`Lines ${below.map((line) => line.lineNumber).join(', ')} are priced below the average cost (RN-VEN-013).`, ['details'], { reason: 'BELOW_COST', lines: below.map((line) => line.lineNumber) });
        }
        const payments = input.payments ?? [];
        if (sale.paymentCondition === 'CASH') {
          const paid = payments.reduce((sum, item) => sum.plus(d(item.amount)), d(0)).toDecimalPlaces(2);
          if (!paid.equals(d(sale.total))) throw invalid(`Cash sales require payments equal to the total (${d(sale.total).toFixed(2)}).`, ['payments'], { reason: 'PAYMENTS_MISMATCH' });
        } else if (payments.length) throw invalid('Credit sales are collected through accounts receivable.', ['payments']);
        const number = await reserveNumber(client, companyId, sale.pointOfSaleId, sale.documentType);
        const now = new Date();
        await repository.updateSale(companyId, id, {
          status: 'CONFIRMED', documentNumber: number, dteGenerationCode: newUuid().toUpperCase(),
          dteControlNumber: buildControlNumber(sale.documentType, pointOfSale.mhEstablishmentCode, pointOfSale.mhPointOfSaleCode, number),
          customerSnapshot: customerSnapshot(customer), receiverName: receiverName ?? null, receiverDocument: receiverDocument ?? null,
          saleDate: now, dueDate: sale.paymentCondition === 'CREDIT' ? addDays(today(), sale.creditDays) : null,
          amountInWords: amountInWords(sale.total), confirmedAt: now, confirmedByUserId: context.actorUserId,
        }, client);
        await repository.createPayments(payments.map((item) => ({
          companyId, saleId: id, paymentMethod: item.paymentMethod, mhPaymentCode: mhPaymentCodes[item.paymentMethod],
          amount: d(item.amount).toDecimalPlaces(2), reference: item.reference ?? null, receivedAt: now, receivedByUserId: context.actorUserId,
        })), client);
        if (sale.deliveryMode === 'IMMEDIATE')
          await postDelivery(companyId, { ...sale, status: 'CONFIRMED' }, { deliveryType: 'PICKUP', receivedByName: receiverName }, context, client);
        const updated = await get(companyId, id, client);
        await record(companyId, sale, updated, context, { action: 'CONFIRM' }, client);
        return updated;
      });
    },
    deliver(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const sale = await locked(companyId, id, input.expectedUpdatedAt, client);
        if (!['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(sale.status)) throw conflict('Only confirmed sales with pending lines can be delivered.');
        await postDelivery(companyId, sale, input, context, client);
        const updated = await get(companyId, id, client);
        await record(companyId, sale, updated, context, { action: 'DELIVER' }, client);
        return updated;
      });
    },
    /** RN-VEN-010: sin entregas ni movimientos; el correlativo usado no se reutiliza. */
    cancel(companyId, id, { expectedUpdatedAt, reason }, context) {
      return runInTransaction(async (client) => {
        const sale = await locked(companyId, id, expectedUpdatedAt, client);
        if (!['DRAFT', 'CONFIRMED'].includes(sale.status)) throw conflict('Only draft or undelivered confirmed sales can be cancelled.');
        await repository.updateSale(companyId, id, {
          status: 'CANCELLED', cancellationReason: reason, cancelledAt: new Date(), cancelledByUserId: context.actorUserId,
          ...(sale.documentNumber ? { dteStatus: 'INVALIDATED' } : {}),
        }, client);
        const updated = await get(companyId, id, client);
        await record(companyId, sale, updated, context, { action: 'CANCEL', reason }, client);
        return updated;
      });
    },
    /** RN-VEN-011: reversa las entregas y deja el DTE INVALIDATED. */
    void(companyId, id, { expectedUpdatedAt, reason }, context) {
      return runInTransaction(async (client) => {
        const sale = await locked(companyId, id, expectedUpdatedAt, client);
        if (!['CONFIRMED', 'PARTIALLY_DELIVERED', 'DELIVERED'].includes(sale.status)) throw conflict('Only confirmed or delivered sales can be voided.');
        const reversed = await inventory.reverseDeliveries(companyId, sale, `Anulación ${sale.code}: ${reason}`, context, client);
        await repository.updateSale(companyId, id, {
          status: 'VOIDED', dteStatus: 'INVALIDATED', voidReason: reason, voidedAt: new Date(), voidedByUserId: context.actorUserId,
        }, client);
        const updated = await get(companyId, id, client);
        await record(companyId, sale, updated, context, { action: 'VOID', reason, reversedDeliveries: reversed }, client);
        return updated;
      });
    },
    async pdfData(companyId, id) {
      const sale = await get(companyId, id);
      return { sale, company: await repository.findCompany(companyId) };
    },
  };
}
