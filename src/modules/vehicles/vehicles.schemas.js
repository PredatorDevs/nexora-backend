import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';
import { normalizePlate, platePattern } from '../../core/validation/sv-documents.js';

export const vehicleTypes = ['PICKUP', 'PANEL', 'TRUCK', 'MOTORCYCLE', 'OTHER'];
const maxYear = new Date().getUTCFullYear() + 1;
const fields = {
  plate: z.string().transform(normalizePlate)
    .refine((value) => platePattern.test(value), 'La placa no es válida (p. ej. P123-456 o C 12-345).'),
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  year: z.number().int().min(1950).max(maxYear).nullable(),
  vehicleType: z.enum(vehicleTypes),
  capacityKg: z.number().positive().max(1e9).nullable(),
  responsibleEmployeeId: z.number().int().positive().nullable(),
  baseWarehouseId: z.number().int().positive(),
};

export const vehicleIdParams = z.object({ id: z.coerce.number().int().positive() });
export const vehiclesListQuery = createListQuerySchema([
  'createdAt', 'code', 'plate', 'isActive',
]).extend({
  baseWarehouseId: z.coerce.number().int().positive().optional(),
  vehicleType: z.enum(vehicleTypes).optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
export const createVehicleBody = z.object({
  ...fields,
  year: fields.year.optional().default(null),
  capacityKg: fields.capacityKg.optional().default(null),
  responsibleEmployeeId: fields.responsibleEmployeeId.optional().default(null),
});
export const updateVehicleBody = z.object({
  ...Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, schema.optional()])),
  expectedUpdatedAt: z.string().datetime(),
}).refine(
  (value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'),
  'Debes enviar al menos un campo.',
);
export const updateVehicleStatusBody = z.object({
  isActive: z.boolean(),
  expectedUpdatedAt: z.string().datetime(),
});
