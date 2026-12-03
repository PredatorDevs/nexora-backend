import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';

const fields = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500).nullable().optional(),
};
const expected = { expectedUpdatedAt: z.string().datetime() };
export const priceListIdParams = z.object({ priceListId: z.coerce.number().int().positive() });
export const priceListsQuery = createListQuerySchema(['createdAt', 'code', 'name', 'isActive']).extend({
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
export const createPriceListBody = z.object({ ...fields, isDefault: z.boolean().default(false) });
export const updatePriceListBody = z.object({
  name: fields.name.optional(), description: fields.description, ...expected,
}).refine((value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'), 'At least one field is required.');
export const priceListStatusBody = z.object({ isActive: z.boolean(), ...expected });
export const priceListDefaultBody = z.object(expected);
