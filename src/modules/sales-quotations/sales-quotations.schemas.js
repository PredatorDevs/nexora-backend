import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';

const id = z.number().int().positive();
const queryId = z.coerce.number().int().positive();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');
const expected = { expectedUpdatedAt: z.string().datetime() };
export const quotationStatuses = ['DRAFT', 'ISSUED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'CONVERTED'];

const line = z.object({
  productId: id,
  quantity: z.coerce.number().positive().max(1e9),
  unitPrice: z.coerce.number().min(0).max(1e12).nullable().optional(),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  taxClassification: z.enum(['TAXED', 'EXEMPT', 'NON_SUBJECT']).optional(),
  notes: z.string().trim().min(1).max(500).nullable().optional(),
});
const header = {
  branchId: id,
  customerId: id,
  priceListId: id.optional(),
  sellerEmployeeId: id.nullable().optional(),
  quotationDate: date.optional(),
  validUntil: date.optional(),
  intendedDocumentType: z.enum(['FCF', 'CCF', 'FEX']).optional(),
  paymentCondition: z.enum(['CASH', 'CREDIT']).optional(),
  creditDays: z.number().int().min(0).max(365).optional(),
  notes: z.string().trim().min(1).max(5000).nullable().optional(),
};
export const quotationIdParams = z.object({ quotationId: z.coerce.number().int().positive() });
export const quotationsQuery = createListQuerySchema(['createdAt', 'code', 'quotationDate', 'validUntil', 'total', 'status']).extend({
  status: z.enum(quotationStatuses).optional(),
  customerId: queryId.optional(),
  branchId: queryId.optional(),
  dateFrom: date.optional(),
  dateTo: date.optional(),
});
export const productOptionsQuery = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  priceListId: queryId.optional(),
  branchId: queryId.optional(),
});
export const createQuotationBody = z.object({ ...header, details: z.array(line).min(1).max(300) });
export const updateQuotationBody = z.object({
  ...Object.fromEntries(Object.entries(header).map(([key, schema]) => [key, schema.optional()])),
  details: z.array(line).min(1).max(300).optional(),
  ...expected,
});
export const transitionBody = z.object(expected);
export const reasonBody = z.object({ ...expected, reason: z.string().trim().min(3).max(5000) });
