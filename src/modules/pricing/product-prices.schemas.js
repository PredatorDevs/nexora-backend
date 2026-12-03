import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';

const id = z.number().int().positive();
const queryId = z.coerce.number().int().positive();
const amount = z.coerce.number().min(0).max(1e12);
const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true').optional();
const expected = { expectedUpdatedAt: z.string().datetime() };
export const productPriceStatuses = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED'];

export const productPriceIdParams = z.object({ productPriceId: z.coerce.number().int().positive() });
export const productPricesQuery = createListQuerySchema(['createdAt', 'status', 'approvedAt']).extend({
  priceListId: queryId.optional(),
  productId: queryId.optional(),
  status: z.enum(productPriceStatuses).optional(),
});
export const priceCatalogQuery = z.object({
  priceListId: queryId,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().min(1).max(100).optional(),
  categoryId: queryId.optional(),
  brandId: queryId.optional(),
  minimumMarginPercent: z.coerce.number().min(-100).max(10000).optional(),
  onlyBelowMinimum: booleanQuery,
  onlyWithoutPrice: booleanQuery,
  onlyPending: booleanQuery,
});
export const proposeProductPriceBody = z.object({
  priceListId: id,
  productId: id,
  unitPrice: amount,
  minUnitPrice: amount.optional(),
  confirmBelowCost: z.boolean().default(false),
  notes: z.string().trim().min(1).max(5000).nullable().optional(),
}).refine((value) => value.minUnitPrice === undefined || value.minUnitPrice <= value.unitPrice, {
  path: ['minUnitPrice'], message: 'The minimum price cannot exceed the price.',
});
export const bulkProposeBody = z.object({
  priceListId: id,
  categoryId: id.optional(),
  brandId: id.optional(),
  basis: z.enum(['COST', 'CURRENT_PRICE']),
  percent: z.coerce.number().min(-99).max(10000),
  minPriceDiscountPercent: z.coerce.number().min(0).max(100).default(0),
  decimals: z.number().int().min(0).max(6).default(2),
  confirmBelowCost: z.boolean().default(false),
  notes: z.string().trim().min(1).max(5000).nullable().optional(),
});
export const approveProductPriceBody = z.object(expected);
export const bulkApproveBody = z.object({
  items: z.array(z.object({ id, ...expected })).min(1).max(500),
});
export const rejectProductPriceBody = z.object({ ...expected, reason: z.string().trim().min(3).max(5000) });
