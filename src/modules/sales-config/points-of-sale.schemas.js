import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';
import { mhCodePattern, salesDocumentTypes } from './sales-documents.js';

const mhCode = z.string().trim().toUpperCase().regex(mhCodePattern, 'Use 4 letters or digits (MH code).');
const fields = {
  branchId: z.number().int().positive(),
  name: z.string().trim().min(1).max(120),
  mhEstablishmentCode: mhCode,
  mhPointOfSaleCode: mhCode,
  defaultWarehouseId: z.number().int().positive(),
};
const expected = { expectedUpdatedAt: z.string().datetime() };
export const pointOfSaleIdParams = z.object({ pointOfSaleId: z.coerce.number().int().positive() });
export const sequenceParams = pointOfSaleIdParams.extend({ documentType: z.enum(salesDocumentTypes) });
export const pointsOfSaleQuery = createListQuerySchema(['createdAt', 'code', 'name', 'isActive']).extend({
  branchId: z.coerce.number().int().positive().optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
export const createPointOfSaleBody = z.object(fields);
export const updatePointOfSaleBody = z.object({
  ...Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, schema.optional()])), ...expected,
}).refine((value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'), 'At least one field is required.');
export const pointOfSaleStatusBody = z.object({ isActive: z.boolean(), ...expected });
export const updateSequenceBody = z.object({
  nextNumber: z.coerce.number().int().min(1).max(999999999999999).optional(),
  prefix: z.string().trim().min(1).max(20).nullable().optional(),
  ...expected,
}).refine((value) => value.nextNumber !== undefined || value.prefix !== undefined, 'At least one field is required.');
