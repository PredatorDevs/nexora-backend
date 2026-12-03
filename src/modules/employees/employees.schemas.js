import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';
import { isValidDui, normalizeDui } from '../../core/validation/sv-documents.js';

const optionalText = (max) => z.string().trim().max(max).nullable()
  .transform((value) => value || null);
const dui = z.string().trim().transform(normalizeDui)
  .refine(isValidDui, 'El DUI no es válido. Usa el formato ########-# con su dígito verificador.')
  .nullable();
const email = z.string().trim().toLowerCase().email('Ingresa un correo válido.').max(191).nullable()
  .or(z.literal('').transform(() => null));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD.').nullable();

const fields = {
  firstNames: z.string().trim().min(1).max(120),
  lastNames: z.string().trim().min(1).max(120),
  dui,
  email,
  phone: optionalText(30),
  jobTitle: optionalText(120),
  branchId: z.number().int().positive(),
  isDriver: z.boolean(),
  driverLicenseNumber: optionalText(30),
  driverLicenseExpiresAt: date,
  membershipId: z.number().int().positive().nullable(),
};

export const employeeIdParams = z.object({ id: z.coerce.number().int().positive() });
export const employeesListQuery = createListQuerySchema([
  'createdAt', 'code', 'lastNames', 'firstNames', 'isActive',
]).extend({
  branchId: z.coerce.number().int().positive().optional(),
  isDriver: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  isActive: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
});
export const createEmployeeBody = z.object({
  ...fields,
  dui: fields.dui.optional().default(null),
  email: fields.email.optional().default(null),
  phone: fields.phone.optional().default(null),
  jobTitle: fields.jobTitle.optional().default(null),
  isDriver: fields.isDriver.optional().default(false),
  driverLicenseNumber: fields.driverLicenseNumber.optional().default(null),
  driverLicenseExpiresAt: fields.driverLicenseExpiresAt.optional().default(null),
  membershipId: fields.membershipId.optional().default(null),
});
export const updateEmployeeBody = z.object({
  ...Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, schema.optional()])),
  expectedUpdatedAt: z.string().datetime(),
}).refine(
  (value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt'),
  'Debes enviar al menos un campo.',
);
export const updateEmployeeStatusBody = z.object({
  isActive: z.boolean(),
  expectedUpdatedAt: z.string().datetime(),
});
