import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { priceListSnapshot } from '../entity-changes/entity-change.snapshots.js';

const notFound = () => new AppError({ code: errorCodes.notFound, message: 'The requested price list was not found.', statusCode: 404 });
const conflict = (message) => new AppError({ code: errorCodes.conflict, message, statusCode: 409 });

export function createPriceListsService({ repository, entityChangeService, runInTransaction, generateCode = generateBusinessCode }) {
  const record = (companyId, oldValue, newValue, context, metadata, client) => entityChangeService?.record({
    schemaName: entitySchemas.companies, entityType: entityTypes.priceList, entityId: newValue?.id ?? oldValue.id, companyId,
    operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
    context, oldValues: priceListSnapshot(oldValue), newValues: priceListSnapshot(newValue), metadata,
  }, client);
  async function get(companyId, id, client) {
    const item = await repository.find(companyId, id, client);
    if (!item) throw notFound();
    return item;
  }
  /** Quita la marca predeterminada de la lista actual (si es otra). */
  async function clearDefault(companyId, exceptId, context, client) {
    const current = await repository.findDefault(companyId, client);
    if (!current || current.id === exceptId) return;
    const updated = await repository.update(companyId, current.id, null, { isDefault: false }, client);
    await record(companyId, current, updated, context, { reason: 'DEFAULT_CHANGED' }, client);
  }
  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { priceLists: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    get: (companyId, id) => get(companyId, id),
    create(companyId, { isDefault, ...data }, context) {
      return runInTransaction(async (client) => {
        await repository.lockCompanyLists(companyId, client);
        const hasDefault = Boolean(await repository.findDefault(companyId, client));
        const makeDefault = isDefault || !hasDefault;
        if (makeDefault) await clearDefault(companyId, null, context, client);
        const code = await generateCode(client, businessCodeEntities.priceList, { companyId });
        const created = await repository.create(companyId, { ...data, code, isDefault: makeDefault }, client);
        await record(companyId, null, created, context, null, client);
        return created;
      });
    },
    async update(companyId, id, { expectedUpdatedAt, ...changes }, context) {
      const existing = await get(companyId, id);
      return runInTransaction(async (client) => {
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), changes, client);
        if (!updated) throw concurrencyConflict('price list', existing.updatedAt);
        await record(companyId, existing, updated, context, null, client);
        return updated;
      });
    },
    async changeStatus(companyId, id, { isActive, expectedUpdatedAt }, context) {
      const existing = await get(companyId, id);
      if (!isActive && existing.isDefault) throw conflict('The default price list cannot be deactivated. Set another default first.');
      return runInTransaction(async (client) => {
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), { isActive }, client);
        if (!updated) throw concurrencyConflict('price list', existing.updatedAt);
        await record(companyId, existing, updated, context, { reason: 'STATUS_CHANGE' }, client);
        return updated;
      });
    },
    async setDefault(companyId, id, { expectedUpdatedAt }, context) {
      const existing = await get(companyId, id);
      if (!existing.isActive) throw conflict('Only an active price list can be the default.');
      return runInTransaction(async (client) => {
        await repository.lockCompanyLists(companyId, client);
        await clearDefault(companyId, id, context, client);
        if (existing.isDefault) return existing;
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), { isDefault: true }, client);
        if (!updated) throw concurrencyConflict('price list', existing.updatedAt);
        await record(companyId, existing, updated, context, { reason: 'DEFAULT_CHANGED' }, client);
        return updated;
      });
    },
  };
}
