import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { vehicleSnapshot } from '../entity-changes/entity-change.snapshots.js';

const notFound = () => new AppError({ code: errorCodes.notFound, message: 'No se encontró el vehículo solicitado.', statusCode: 404 });
const invalid = (message, fields) => new AppError({
  code: errorCodes.validation, message, statusCode: 400, details: fields ? { fields } : undefined,
});
const conflict = (message, details) => new AppError({ code: errorCodes.conflict, message, statusCode: 409, details });

export function createVehiclesService({ repository, entityChangeService, runInTransaction, generateCode = generateBusinessCode }) {
  async function validate(companyId, data, excludeId, client) {
    if (data.baseWarehouseId !== undefined) {
      const warehouse = await repository.findWarehouse(companyId, data.baseWarehouseId, client);
      if (!warehouse || !warehouse.isActive)
        throw invalid('El almacén base debe existir y estar activo en esta empresa.', ['baseWarehouseId']);
    }
    if (data.responsibleEmployeeId) {
      const employee = await repository.findEmployee(companyId, data.responsibleEmployeeId, client);
      if (!employee || !employee.isActive)
        throw invalid('El empleado responsable debe existir y estar activo en esta empresa.', ['responsibleEmployeeId']);
    }
    if (data.plate) {
      const owner = await repository.findByPlate(companyId, data.plate, excludeId, client);
      if (owner) throw conflict(`La placa ${data.plate} ya está registrada en el vehículo ${owner.code}.`, { fields: ['plate'] });
    }
  }
  const record = (companyId, oldValue, newValue, context, metadata, client) => entityChangeService?.record({
    schemaName: entitySchemas.companies,
    entityType: entityTypes.vehicle,
    entityId: newValue?.id ?? oldValue.id,
    companyId,
    operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
    context,
    oldValues: vehicleSnapshot(oldValue),
    newValues: vehicleSnapshot(newValue),
    metadata,
  }, client);

  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { vehicles: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    async get(companyId, id) {
      const vehicle = await repository.find(companyId, id);
      if (!vehicle) throw notFound();
      return vehicle;
    },
    create(companyId, data, context) {
      return runInTransaction(async (client) => {
        await validate(companyId, data, null, client);
        const code = await generateCode(client, businessCodeEntities.vehicle, { companyId });
        const created = await repository.create(companyId, { ...data, code }, client);
        await record(companyId, null, created, context, null, client);
        return created;
      });
    },
    async update(companyId, id, data, context) {
      const existing = await this.get(companyId, id);
      const { expectedUpdatedAt, ...changes } = data;
      return runInTransaction(async (client) => {
        await validate(companyId, changes, id, client);
        if (changes.baseWarehouseId && changes.baseWarehouseId !== existing.baseWarehouseId) {
          const usage = await repository.countActiveUsage(companyId, id, client);
          if (usage.inTransitStock > 0 || usage.activeTransfers > 0)
            throw conflict('No se puede cambiar el almacén base de un vehículo con mercancía en tránsito o traslados activos.', usage);
        }
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), changes, client);
        if (!updated) throw concurrencyConflict('vehicle', existing.updatedAt);
        await record(companyId, existing, updated, context, null, client);
        return updated;
      });
    },
    async changeStatus(companyId, id, { isActive, expectedUpdatedAt }, context) {
      const existing = await this.get(companyId, id);
      return runInTransaction(async (client) => {
        if (isActive) {
          await validate(companyId, { baseWarehouseId: existing.baseWarehouseId, responsibleEmployeeId: existing.responsibleEmployeeId }, id, client);
        } else {
          const usage = await repository.countActiveUsage(companyId, id, client);
          if (usage.inTransitStock > 0 || usage.activeTransfers > 0 || usage.activeDeliveries > 0)
            throw conflict('No se puede desactivar un vehículo con mercancía en tránsito, traslados o entregas activos.', usage);
        }
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), { isActive }, client);
        if (!updated) throw concurrencyConflict('vehicle', existing.updatedAt);
        await record(companyId, existing, updated, context, { reason: 'STATUS_CHANGE' }, client);
        return updated;
      });
    },
  };
}
