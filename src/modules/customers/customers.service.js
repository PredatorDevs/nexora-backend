import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import {
  isValidDui, isValidNit, isValidNrc, normalizeDui, normalizeNit, normalizeNrc,
} from '../../core/validation/sv-documents.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { customerContactSnapshot, customerSnapshot } from '../entity-changes/entity-change.snapshots.js';

const notFound = (resource) => new AppError({ code: errorCodes.notFound, message: `The requested ${resource} was not found.`, statusCode: 404 });
const invalid = (message, fields) => new AppError({
  code: errorCodes.validation, message, details: fields ? { fields } : undefined, statusCode: 400,
});
const conflict = (message) => new AppError({ code: errorCodes.conflict, message, statusCode: 409 });

/** Campos editables del cliente genérico "Consumidor final" (RN-CLI-003). */
const finalConsumerEditable = new Set(['email', 'phone', 'notes', 'priceListId']);
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/**
 * Normaliza documentos y aplica RN-CLI-001/002 sobre el cliente completo (creación o
 * resultado de una actualización). Devuelve los campos normalizados.
 */
export function normalizeCustomerFiscalData(data) {
  const value = { ...data };
  if (!value.documentType !== !value.documentNumber)
    throw invalid('Document type and number must be provided together.', ['documentType', 'documentNumber']);
  if (value.documentType === 'DUI') {
    value.documentNumber = normalizeDui(value.documentNumber);
    if (!isValidDui(value.documentNumber)) throw invalid('The DUI is not valid (########-#).', ['documentNumber']);
    if (value.personType !== 'NATURAL') throw invalid('A DUI belongs to a natural person.', ['personType']);
  }
  if (value.documentType === 'NIT') {
    value.documentNumber = normalizeNit(value.documentNumber);
    if (!isValidNit(value.documentNumber, { allowDui: value.personType === 'NATURAL' }))
      throw invalid('The NIT is not valid (####-######-###-#; a natural person may use the DUI).', ['documentNumber']);
  }
  if (value.nrc) {
    value.nrc = normalizeNrc(value.nrc);
    if (!isValidNrc(value.nrc)) throw invalid('The NRC is not valid (######-#).', ['nrc']);
  }
  const taxpayer = value.taxpayerType && value.taxpayerType !== 'NONE';
  if (value.nrc && !taxpayer)
    throw invalid('A customer with NRC must have a taxpayer type other than NONE.', ['taxpayerType']);
  if (taxpayer && !value.nrc)
    throw invalid('A taxpayer customer requires an NRC.', ['nrc']);
  if (value.nrc && !value.economicActivityId)
    throw invalid('A customer with NRC requires an economic activity.', ['economicActivityId']);
  if (value.nrc && !value.addressLine)
    throw invalid('A customer with NRC requires a complete address.', ['addressLine']);
  if (value.isVatExempt && !value.exemptionReference)
    throw invalid('A VAT-exempt customer requires the exemption reference.', ['exemptionReference']);
  if (!value.isVatExempt) value.exemptionReference = null;
  if (value.defaultPaymentCondition === 'CREDIT' && !(value.creditDays > 0))
    throw invalid('Credit customers require credit days.', ['creditDays']);
  if (value.defaultPaymentCondition === 'CASH') value.creditDays = 0;
  return value;
}

export function createCustomersService({
  repository, entityChangeService, runInTransaction, generateCode = generateBusinessCode,
}) {
  async function validateReferences(companyId, data, requireActiveCompany, client) {
    const value = await repository.findReferences(companyId, data, client);
    if (!value.company || (requireActiveCompany && value.company.status !== 'ACTIVE'))
      throw invalid('An active company is required.');
    if (!value.country) throw invalid('The selected country does not exist or is inactive.', ['countryId']);
    const subdivisions = ['departmentId', 'municipalityId', 'districtId'];
    if (value.country.abbreviation === 'SV') {
      if (!data.isFinalConsumer && !value.district)
        throw invalid('Department, municipality, and district are required and must form an active valid hierarchy for El Salvador.', subdivisions);
    } else {
      if (subdivisions.some((field) => data[field]))
        throw invalid('A foreign address cannot use El Salvador subdivision catalogs.', subdivisions);
      if (!data.addressLine) throw invalid('A foreign customer requires an address.', ['addressLine']);
      if (data.nrc) throw invalid('Only customers in El Salvador can have an NRC.', ['nrc']);
    }
    if (data.economicActivityId && !value.economicActivity)
      throw invalid('The selected economic activity does not exist or is inactive.', ['economicActivityId']);
    if (data.priceListId && !value.priceList)
      throw invalid('The selected price list does not exist or is inactive.', ['priceListId']);
  }
  const record = (entityType, companyId, oldValue, newValue, context, metadata, client) => {
    const snapshot = entityType === entityTypes.customer ? customerSnapshot : customerContactSnapshot;
    return entityChangeService?.record({
      schemaName: entitySchemas.companies, entityType, entityId: newValue?.id ?? oldValue.id, companyId,
      operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
      context, oldValues: snapshot(oldValue), newValues: snapshot(newValue), metadata,
    }, client);
  };
  async function getCustomer(companyId, customerId, client) {
    const customer = await repository.findCustomer(companyId, customerId, client);
    if (!customer) throw notFound('customer');
    return customer;
  }
  async function getActiveCustomer(companyId, customerId, client) {
    const customer = await getCustomer(companyId, customerId, client);
    if (!customer.isActive) throw invalid('An active customer is required.', ['customerId']);
    return customer;
  }
  async function getContact(companyId, customerId, contactId, client) {
    const contact = await repository.findContact(companyId, customerId, contactId, client);
    if (!contact) throw notFound('customer contact');
    return contact;
  }
  async function unsetPreviousPrimary(companyId, customerId, exceptId, context, client) {
    const previous = await repository.findPrimaryContact(companyId, customerId, client);
    if (!previous || previous.id === exceptId) return;
    const updated = await repository.updateContact(companyId, customerId, previous.id, previous.updatedAt, { isPrimary: false }, client);
    if (!updated) throw concurrencyConflict('customer contact', previous.updatedAt);
    await record(entityTypes.customerContact, companyId, previous, updated, context, { reason: 'PRIMARY_CONTACT_CHANGED' }, client);
  }
  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { customers: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    get(companyId, customerId) {
      return getCustomer(companyId, customerId);
    },
    getFinalConsumer: async (companyId) => {
      const customer = await repository.findFinalConsumer(companyId);
      if (!customer) throw notFound('final consumer customer');
      return customer;
    },
    create(companyId, data, context) {
      const fields = normalizeCustomerFiscalData(data);
      return runInTransaction(async (client) => {
        await validateReferences(companyId, fields, true, client);
        const code = await generateCode(client, businessCodeEntities.customer, { companyId });
        const created = await repository.createCustomer(companyId, { ...fields, code }, client);
        await record(entityTypes.customer, companyId, null, created, context, null, client);
        return created;
      });
    },
    async update(companyId, customerId, data, context) {
      const existing = await getCustomer(companyId, customerId);
      const { expectedUpdatedAt, ...changes } = data;
      if (existing.isFinalConsumer && Object.keys(changes).some((key) => !finalConsumerEditable.has(key)))
        throw conflict('The final consumer customer only allows changing email, phone, and notes.');
      const merged = { ...existing };
      for (const key of Object.keys(changes)) merged[key] = changes[key];
      const normalized = existing.isFinalConsumer ? merged : normalizeCustomerFiscalData(merged);
      const payload = Object.fromEntries(Object.keys(changes).map((key) => [key, normalized[key]]));
      // Campos derivados por la normalización aunque no vinieran en el cuerpo.
      for (const key of ['documentNumber', 'nrc', 'exemptionReference', 'creditDays'])
        if (!has(payload, key) && normalized[key] !== existing[key]) payload[key] = normalized[key];
      return runInTransaction(async (client) => {
        await validateReferences(companyId, normalized, false, client);
        const updated = await repository.updateCustomer(companyId, customerId, new Date(expectedUpdatedAt), payload, client);
        if (!updated) throw concurrencyConflict('customer', existing.updatedAt);
        await record(entityTypes.customer, companyId, existing, updated, context, null, client);
        return updated;
      });
    },
    async changeStatus(companyId, customerId, { isActive, expectedUpdatedAt }, context) {
      const existing = await getCustomer(companyId, customerId);
      if (existing.isFinalConsumer && !isActive) throw conflict('The final consumer customer cannot be deactivated.');
      return runInTransaction(async (client) => {
        if (isActive) await validateReferences(companyId, existing, true, client);
        const updated = await repository.updateCustomer(companyId, customerId, new Date(expectedUpdatedAt), { isActive }, client);
        if (!updated) throw concurrencyConflict('customer', existing.updatedAt);
        await record(entityTypes.customer, companyId, existing, updated, context, { reason: 'STATUS_CHANGE' }, client);
        return updated;
      });
    },
    async listContacts(companyId, customerId, query) {
      await getCustomer(companyId, customerId);
      const result = await repository.listContacts(companyId, customerId, query);
      return { contacts: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    getContact(companyId, customerId, contactId) {
      return getContact(companyId, customerId, contactId);
    },
    createContact(companyId, customerId, data, context) {
      return runInTransaction(async (client) => {
        const customer = await getActiveCustomer(companyId, customerId, client);
        if (customer.isFinalConsumer) throw conflict('The final consumer customer cannot have contacts.');
        if (data.isPrimary) await unsetPreviousPrimary(companyId, customerId, null, context, client);
        const created = await repository.createContact(companyId, customerId, data, client);
        await record(entityTypes.customerContact, companyId, null, created, context, null, client);
        return created;
      }, { isolationLevel: 'Serializable' });
    },
    async updateContact(companyId, customerId, contactId, data, context) {
      const existing = await getContact(companyId, customerId, contactId);
      const { expectedUpdatedAt, ...changes } = data;
      return runInTransaction(async (client) => {
        const updated = await repository.updateContact(companyId, customerId, contactId, new Date(expectedUpdatedAt), changes, client);
        if (!updated) throw concurrencyConflict('customer contact', existing.updatedAt);
        await record(entityTypes.customerContact, companyId, existing, updated, context, null, client);
        return updated;
      });
    },
    async changeContactStatus(companyId, customerId, contactId, { isActive, expectedUpdatedAt }, context) {
      const existing = await getContact(companyId, customerId, contactId);
      return runInTransaction(async (client) => {
        if (isActive) await getActiveCustomer(companyId, customerId, client);
        const updated = await repository.updateContact(
          companyId, customerId, contactId, new Date(expectedUpdatedAt),
          isActive ? { isActive: true } : { isActive: false, isPrimary: false }, client,
        );
        if (!updated) throw concurrencyConflict('customer contact', existing.updatedAt);
        await record(entityTypes.customerContact, companyId, existing, updated, context, { reason: 'STATUS_CHANGE' }, client);
        return updated;
      });
    },
    async setPrimaryContact(companyId, customerId, contactId, { expectedUpdatedAt }, context) {
      const existing = await getContact(companyId, customerId, contactId);
      if (!existing.isActive) throw invalid('Only an active contact can be primary.', ['contactId']);
      return runInTransaction(async (client) => {
        await getActiveCustomer(companyId, customerId, client);
        await unsetPreviousPrimary(companyId, customerId, contactId, context, client);
        if (existing.isPrimary) return existing;
        const updated = await repository.updateContact(companyId, customerId, contactId, new Date(expectedUpdatedAt), { isPrimary: true }, client);
        if (!updated) throw concurrencyConflict('customer contact', existing.updatedAt);
        await record(entityTypes.customerContact, companyId, existing, updated, context, { reason: 'PRIMARY_CONTACT_CHANGED' }, client);
        return updated;
      }, { isolationLevel: 'Serializable' });
    },
  };
}
