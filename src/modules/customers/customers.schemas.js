import { z } from 'zod';
import { createListQuerySchema } from '../../core/validation/pagination.js';

const nullableString = (maximum) => z.string().trim().min(1).max(maximum).nullable().optional();
const id = z.number().int().positive();
export const customerPersonTypes = ['NATURAL', 'JURIDICA'];
export const customerDocumentTypes = ['NIT', 'DUI', 'PASSPORT', 'RESIDENT_CARD', 'OTHER'];
export const customerTaxpayerTypes = ['NONE', 'SMALL', 'MEDIUM', 'LARGE'];
export const paymentConditions = ['CASH', 'CREDIT'];

const customerFields = {
  personType: z.enum(customerPersonTypes),
  legalName: z.string().trim().min(1).max(250),
  commercialName: nullableString(250),
  documentType: z.enum(customerDocumentTypes).nullable().optional(),
  documentNumber: nullableString(30),
  nrc: nullableString(20),
  taxpayerType: z.enum(customerTaxpayerTypes).default('NONE'),
  economicActivityId: id.nullable().optional(),
  isWithholdingAgent: z.boolean().default(false),
  isVatExempt: z.boolean().default(false),
  exemptionReference: nullableString(250),
  countryId: id,
  departmentId: id.nullable().optional(),
  municipalityId: id.nullable().optional(),
  districtId: id.nullable().optional(),
  addressLine: nullableString(500),
  email: z.string().trim().toLowerCase().email().max(191).nullable().optional(),
  phone: nullableString(30),
  defaultPaymentCondition: z.enum(paymentConditions).default('CASH'),
  creditDays: z.number().int().min(0).max(365).default(0),
  creditLimit: z.coerce.number().min(0).max(1e15).default(0),
  priceListId: id.nullable().optional(),
  notes: nullableString(5000),
};
const contactFields = {
  fullName: z.string().trim().min(1).max(191),
  jobTitle: nullableString(120),
  phone: nullableString(30),
  email: z.string().trim().toLowerCase().email().max(191).nullable().optional(),
  notes: nullableString(5000),
};
const expected = { expectedUpdatedAt: z.string().datetime() };
const partial = (fields) => Object.fromEntries(Object.entries(fields).map(([key, schema]) => [
  key, (schema instanceof z.ZodDefault ? schema.removeDefault() : schema).optional(),
]));
const someField = (value) => Object.keys(value).some((key) => key !== 'expectedUpdatedAt');

export const customerIdParams = z.object({ customerId: z.coerce.number().int().positive() });
export const customerContactParams = customerIdParams.extend({ contactId: z.coerce.number().int().positive() });
const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true').optional();
export const customersListQuery = createListQuerySchema(['createdAt', 'code', 'legalName', 'isActive']).extend({
  isActive: booleanQuery,
  hasNrc: booleanQuery,
  taxpayerType: z.enum(customerTaxpayerTypes).optional(),
  countryId: z.coerce.number().int().positive().optional(),
});
export const customerContactsListQuery = createListQuerySchema(['createdAt', 'fullName', 'isPrimary', 'isActive']).extend({
  isActive: booleanQuery,
});
export const createCustomerBody = z.object(customerFields);
export const updateCustomerBody = z.object({ ...partial(customerFields), ...expected })
  .refine(someField, 'At least one field is required.');
export const updateCustomerStatusBody = z.object({ isActive: z.boolean(), ...expected });
export const createCustomerContactBody = z.object({ ...contactFields, isPrimary: z.boolean().default(false) });
export const updateCustomerContactBody = z.object({ ...partial(contactFields), ...expected })
  .refine(someField, 'At least one field is required.');
export const updateCustomerContactStatusBody = z.object({ isActive: z.boolean(), ...expected });
export const setPrimaryCustomerContactBody = z.object(expected);
