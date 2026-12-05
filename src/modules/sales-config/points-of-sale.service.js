import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { documentSequenceSnapshot, pointOfSaleSnapshot } from '../entity-changes/entity-change.snapshots.js';
import { defaultSequenceTypes } from './sales-documents.js';

const notFound = (resource) => new AppError({ code: errorCodes.notFound, message: `The requested ${resource} was not found.`, statusCode: 404 });
const invalid = (message, fields) => new AppError({ code: errorCodes.validation, message, details: fields ? { fields } : undefined, statusCode: 400 });

/** Serializa BigInt para la respuesta JSON. */
const sequenceView = (item) => item && { ...item, nextNumber: item.nextNumber.toString() };

export function createPointsOfSaleService({ repository, entityChangeService, runInTransaction, generateCode = generateBusinessCode }) {
  const record = (entityType, companyId, oldValue, newValue, context, metadata, client) => {
    const snapshot = entityType === entityTypes.pointOfSale ? pointOfSaleSnapshot : documentSequenceSnapshot;
    return entityChangeService?.record({
      schemaName: entitySchemas.companies, entityType, entityId: newValue?.id ?? oldValue.id, companyId,
      operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
      context, oldValues: snapshot(oldValue), newValues: snapshot(newValue), metadata,
    }, client);
  };
  async function get(companyId, id, client) {
    const item = await repository.find(companyId, id, client);
    if (!item) throw notFound('point of sale');
    return item;
  }
  /** RN-VEN-001: el almacén por defecto pertenece a la sucursal del punto de venta. */
  async function validateReferences(companyId, { branchId, defaultWarehouseId }, client) {
    const [branch, warehouse] = await Promise.all([
      repository.findBranch(companyId, branchId, client),
      repository.findWarehouse(companyId, defaultWarehouseId, client),
    ]);
    if (!branch || branch.status !== 'ACTIVE') throw invalid('An active branch is required.', ['branchId']);
    if (!warehouse || !warehouse.isActive) throw invalid('An active warehouse is required.', ['defaultWarehouseId']);
    if (warehouse.branchId !== branchId) throw invalid('The default warehouse must belong to the point of sale branch.', ['defaultWarehouseId']);
  }
  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { pointsOfSale: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    get: (companyId, id) => get(companyId, id),
    create(companyId, data, context) {
      return runInTransaction(async (client) => {
        await validateReferences(companyId, data, client);
        const code = await generateCode(client, businessCodeEntities.pointOfSale, { companyId });
        const created = await repository.create(companyId, { ...data, code }, defaultSequenceTypes, client);
        await record(entityTypes.pointOfSale, companyId, null, created, context, null, client);
        return created;
      });
    },
    async update(companyId, id, { expectedUpdatedAt, ...changes }, context) {
      const existing = await get(companyId, id);
      return runInTransaction(async (client) => {
        if (changes.branchId !== undefined || changes.defaultWarehouseId !== undefined)
          await validateReferences(companyId, {
            branchId: changes.branchId ?? existing.branchId,
            defaultWarehouseId: changes.defaultWarehouseId ?? existing.defaultWarehouseId,
          }, client);
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), changes, client);
        if (!updated) throw concurrencyConflict('point of sale', existing.updatedAt);
        await record(entityTypes.pointOfSale, companyId, existing, updated, context, null, client);
        return updated;
      });
    },
    async changeStatus(companyId, id, { isActive, expectedUpdatedAt }, context) {
      const existing = await get(companyId, id);
      return runInTransaction(async (client) => {
        if (isActive) await validateReferences(companyId, existing, client);
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), { isActive }, client);
        if (!updated) throw concurrencyConflict('point of sale', existing.updatedAt);
        await record(entityTypes.pointOfSale, companyId, existing, updated, context, { reason: 'STATUS_CHANGE' }, client);
        return updated;
      });
    },
    async listSequences(companyId, id) {
      await get(companyId, id);
      return (await repository.listSequences(companyId, id)).map(sequenceView);
    },
    /** El correlativo solo puede avanzar: retroceder generaría números duplicados. */
    async updateSequence(companyId, id, documentType, { expectedUpdatedAt, nextNumber, prefix }, context) {
      await get(companyId, id);
      const existing = await repository.findSequence(companyId, id, documentType);
      if (!existing) throw notFound('document sequence');
      if (nextNumber !== undefined && BigInt(nextNumber) < existing.nextNumber)
        throw invalid('The next number cannot be lower than the current one.', ['nextNumber']);
      return runInTransaction(async (client) => {
        const updated = await repository.updateSequence(companyId, existing.id, new Date(expectedUpdatedAt), {
          ...(nextNumber !== undefined ? { nextNumber: BigInt(nextNumber) } : {}),
          ...(prefix !== undefined ? { prefix } : {}),
        }, client);
        if (!updated) throw concurrencyConflict('document sequence', existing.updatedAt);
        await record(entityTypes.documentSequence, companyId, existing, updated, context, null, client);
        return sequenceView(updated);
      });
    },
  };
}
