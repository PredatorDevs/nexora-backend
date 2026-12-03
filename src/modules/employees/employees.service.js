import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { AppError } from '../../core/errors/app-error.js';
import { concurrencyConflict } from '../../core/errors/concurrency.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { entityChangeOperations, entitySchemas, entityTypes } from '../entity-changes/entity-change.constants.js';
import { employeeSnapshot } from '../entity-changes/entity-change.snapshots.js';

const notFound = () => new AppError({ code: errorCodes.notFound, message: 'No se encontró el empleado solicitado.', statusCode: 404 });
const invalid = (message, fields) => new AppError({
  code: errorCodes.validation, message, statusCode: 400, details: fields ? { fields } : undefined,
});
const conflict = (message, fields) => new AppError({
  code: errorCodes.conflict, message, statusCode: 409, details: fields ? { fields } : undefined,
});
const toDate = (value) => (value ? new Date(`${value}T00:00:00.000Z`) : value);
const dateOnly = (value) => new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));

/**
 * RN-EMP-002: un conductor solo puede asignarse si está activo, es conductor y su
 * licencia no está vencida a la fecha de la operación. Lo usan traslados (Etapa 3)
 * y entregas de ventas (Etapa 8).
 */
export function driverAvailabilityError(employee, operationDate = new Date()) {
  if (!employee) return 'El conductor seleccionado no existe en esta empresa.';
  if (!employee.isActive) return `El empleado ${employee.code} está inactivo.`;
  if (!employee.isDriver) return `El empleado ${employee.code} no está registrado como conductor.`;
  if (!employee.driverLicenseExpiresAt) return `El empleado ${employee.code} no tiene fecha de vencimiento de licencia.`;
  if (dateOnly(new Date(employee.driverLicenseExpiresAt)) < dateOnly(operationDate))
    return `La licencia de conducir de ${employee.code} está vencida.`;
  return null;
}

export function createEmployeesService({ repository, entityChangeService, runInTransaction, generateCode = generateBusinessCode }) {
  async function validate(companyId, data, excludeId, client) {
    if (data.branchId !== undefined) {
      const branch = await repository.findBranch(companyId, data.branchId, client);
      if (!branch || branch.status !== 'ACTIVE')
        throw invalid('La sucursal seleccionada debe existir y estar activa en esta empresa.', ['branchId']);
    }
    if (data.membershipId) {
      const membership = await repository.findMembership(companyId, data.membershipId, client);
      if (!membership || membership.status !== 'ACTIVE')
        throw invalid('El usuario seleccionado debe ser un miembro activo de esta empresa.', ['membershipId']);
    }
    if (data.isDriver && (!data.driverLicenseNumber || !data.driverLicenseExpiresAt))
      throw invalid('Un conductor requiere número y fecha de vencimiento de licencia.', ['driverLicenseNumber', 'driverLicenseExpiresAt']);
    const { duiOwner, membershipOwner } = await repository.findConflicts(companyId, data, excludeId, client);
    if (duiOwner) throw conflict(`El DUI ya está registrado para el empleado ${duiOwner.code}.`, ['dui']);
    if (membershipOwner)
      throw conflict(`El usuario ya está vinculado al empleado ${membershipOwner.code} (RN-EMP-001).`, ['membershipId']);
  }
  const record = (companyId, oldValue, newValue, context, metadata, client) => entityChangeService?.record({
    schemaName: entitySchemas.companies,
    entityType: entityTypes.employee,
    entityId: newValue?.id ?? oldValue.id,
    companyId,
    operation: oldValue ? entityChangeOperations.update : entityChangeOperations.create,
    context,
    oldValues: employeeSnapshot(oldValue),
    newValues: employeeSnapshot(newValue),
    metadata,
  }, client);

  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { employees: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    async get(companyId, id) {
      const employee = await repository.find(companyId, id);
      if (!employee) throw notFound();
      return employee;
    },
    create(companyId, data, context) {
      return runInTransaction(async (client) => {
        await validate(companyId, data, null, client);
        const code = await generateCode(client, businessCodeEntities.employee, { companyId });
        const created = await repository.create(companyId, {
          ...data, code, driverLicenseExpiresAt: toDate(data.driverLicenseExpiresAt),
        }, client);
        await record(companyId, null, created, context, null, client);
        return created;
      });
    },
    async update(companyId, id, data, context) {
      const existing = await this.get(companyId, id);
      const { expectedUpdatedAt, ...changes } = data;
      return runInTransaction(async (client) => {
        const merged = {
          isDriver: changes.isDriver ?? existing.isDriver,
          driverLicenseNumber: changes.driverLicenseNumber !== undefined ? changes.driverLicenseNumber : existing.driverLicenseNumber,
          driverLicenseExpiresAt: changes.driverLicenseExpiresAt !== undefined ? changes.driverLicenseExpiresAt : existing.driverLicenseExpiresAt,
          branchId: changes.branchId,
          dui: changes.dui,
          membershipId: changes.membershipId,
        };
        await validate(companyId, merged, id, client);
        const payload = { ...changes };
        if (changes.driverLicenseExpiresAt !== undefined) payload.driverLicenseExpiresAt = toDate(changes.driverLicenseExpiresAt);
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), payload, client);
        if (!updated) throw concurrencyConflict('employee', existing.updatedAt);
        await record(companyId, existing, updated, context, null, client);
        return updated;
      });
    },
    async changeStatus(companyId, id, { isActive, expectedUpdatedAt }, context) {
      const existing = await this.get(companyId, id);
      return runInTransaction(async (client) => {
        if (isActive) {
          await validate(companyId, { branchId: existing.branchId, membershipId: existing.membershipId }, id, client);
        } else {
          const vehicles = await repository.countActiveVehiclesResponsible(companyId, id, client);
          if (vehicles > 0)
            throw conflict(`El empleado es responsable de ${vehicles} vehículo(s) activo(s). Reasigna el responsable antes de desactivarlo.`);
          const transfers = await repository.countActiveTransfersAsDriver(companyId, id, client);
          if (transfers > 0)
            throw conflict(`El empleado conduce ${transfers} traslado(s) activo(s). Ciérralos o cancélalos antes de desactivarlo.`);
        }
        const updated = await repository.update(companyId, id, new Date(expectedUpdatedAt), { isActive }, client);
        if (!updated) throw concurrencyConflict('employee', existing.updatedAt);
        await record(companyId, existing, updated, context, { reason: 'STATUS_CHANGE' }, client);
        return updated;
      });
    },
  };
}
