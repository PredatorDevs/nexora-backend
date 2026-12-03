import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';

const id = z.number().int().positive();
const queryId = z.coerce.number().int().positive();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');
const text = (max) => z.string().trim().min(1).max(max);
const expected = { expectedUpdatedAt: z.string().datetime() };
export const saleStatuses = ['DRAFT', 'CONFIRMED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED', 'VOIDED'];
export const paymentMethods = ['CASH', 'DEBIT_CARD', 'CREDIT_CARD', 'CHECK', 'TRANSFER', 'ELECTRONIC_MONEY', 'OTHER'];

const line = z.object({
  productId: id,
  quantity: z.coerce.number().positive().max(1e9),
  unitPrice: z.coerce.number().min(0).max(1e12).nullable().optional(),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  taxClassification: z.enum(['TAXED', 'EXEMPT', 'NON_SUBJECT']).optional(),
  notes: text(500).nullable().optional(),
});
const header = {
  pointOfSaleId: id,
  customerId: id,
  priceListId: id.optional(),
  sellerEmployeeId: id.nullable().optional(),
  documentType: z.enum(['FCF', 'CCF', 'FEX']).optional(),
  paymentCondition: z.enum(['CASH', 'CREDIT']).optional(),
  creditDays: z.number().int().min(0).max(365).optional(),
  deliveryMode: z.enum(['IMMEDIATE', 'SCHEDULED']).optional(),
  receiverName: text(200).nullable().optional(),
  receiverDocument: text(30).nullable().optional(),
  notes: text(5000).nullable().optional(),
};
export const saleIdParams = z.object({ saleId: z.coerce.number().int().positive() });
export const quotationParams = z.object({ quotationId: z.coerce.number().int().positive() });
export const salesQuery = createListQuerySchema(['createdAt', 'code', 'saleDate', 'total', 'status']).extend({
  status: z.enum(saleStatuses).optional(),
  documentType: z.enum(['FCF', 'CCF', 'FEX']).optional(),
  customerId: queryId.optional(),
  branchId: queryId.optional(),
  pointOfSaleId: queryId.optional(),
  pendingDelivery: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  dateFrom: date.optional(),
  dateTo: date.optional(),
});
export const productOptionsQuery = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  priceListId: queryId.optional(),
  pointOfSaleId: queryId.optional(),
});
export const createSaleBody = z.object({ ...header, details: z.array(line).min(1).max(300) });
export const updateSaleBody = z.object({
  ...Object.fromEntries(Object.entries(header).map(([key, schema]) => [key, schema.optional()])),
  details: z.array(line).min(1).max(300).optional(),
  ...expected,
});
export const convertQuotationBody = z.object({
  pointOfSaleId: id,
  documentType: z.enum(['FCF', 'CCF', 'FEX']).optional(),
  deliveryMode: z.enum(['IMMEDIATE', 'SCHEDULED']).optional(),
});
const payment = z.object({
  paymentMethod: z.enum(paymentMethods),
  amount: z.coerce.number().positive().max(1e12),
  reference: text(100).nullable().optional(),
});
export const confirmSaleBody = z.object({
  ...expected,
  payments: z.array(payment).max(20).default([]),
  receiverName: text(200).nullable().optional(),
  receiverDocument: text(30).nullable().optional(),
});
const allocation = z.object({ inventoryLotId: id, locationId: id, quantity: z.coerce.number().positive() });
export const deliverSaleBody = z.object({
  ...expected,
  warehouseId: id.optional(),
  deliveryType: z.enum(['PICKUP', 'DISPATCH']).default('PICKUP'),
  vehicleId: id.nullable().optional(),
  driverEmployeeId: id.nullable().optional(),
  receivedByName: text(200).nullable().optional(),
  receivedByDocument: text(30).nullable().optional(),
  notes: text(500).nullable().optional(),
  lines: z.array(z.object({
    saleDetailId: id,
    quantity: z.coerce.number().positive().max(1e9),
    allocations: z.array(allocation).max(50).optional(),
  })).min(1).max(300).optional(),
});
export const reasonBody = z.object({ ...expected, reason: z.string().trim().min(3).max(5000) });
