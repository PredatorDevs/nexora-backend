import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmployeeBody, updateEmployeeBody } from '../../../../src/modules/employees/employees.schemas.js';
import { createEmployeesService, driverAvailabilityError } from '../../../../src/modules/employees/employees.service.js';

const base = { firstNames: 'Ana', lastNames: 'López', branchId: 2 };
const stored = (extra = {}) => ({
  id: 7, companyId: 1, code: 'EMP-000001', ...base, dui: null, isDriver: false,
  driverLicenseNumber: null, driverLicenseExpiresAt: null, membershipId: null,
  isActive: true, createdAt: new Date(), updatedAt: new Date('2026-12-01T00:00:00Z'), ...extra,
});

describe('employees service', () => {
  let repository;
  let service;
  beforeEach(() => {
    repository = {
      findBranch: vi.fn().mockResolvedValue({ id: 2, status: 'ACTIVE' }),
      findMembership: vi.fn().mockResolvedValue({ id: 5, status: 'ACTIVE' }),
      findConflicts: vi.fn().mockResolvedValue({ duiOwner: null, membershipOwner: null }),
      countActiveVehiclesResponsible: vi.fn().mockResolvedValue(0),
      countActiveTransfersAsDriver: vi.fn().mockResolvedValue(0),
      find: vi.fn().mockResolvedValue(stored()),
      create: vi.fn().mockImplementation(async (companyId, data) => stored(data)),
      update: vi.fn().mockImplementation(async () => stored({ isActive: false })),
    };
    service = createEmployeesService({
      repository,
      entityChangeService: { record: vi.fn() },
      runInTransaction: (operation) => operation({ tx: true }),
      generateCode: vi.fn().mockResolvedValue('EMP-000001'),
    });
  });

  it('crea un empleado con código automático en su empresa', async () => {
    const body = createEmployeeBody.parse(base);
    await service.create(1, body, { actorUserId: 9 });
    expect(repository.create).toHaveBeenCalledWith(1, expect.objectContaining({ code: 'EMP-000001', isDriver: false }), { tx: true });
  });

  it('exige licencia completa a los conductores', async () => {
    const body = createEmployeeBody.parse({ ...base, isDriver: true, driverLicenseNumber: 'L-1' });
    await expect(service.create(1, body, {})).rejects.toMatchObject({ statusCode: 400 });
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('guarda la fecha de vencimiento como fecha UTC', async () => {
    const body = createEmployeeBody.parse({ ...base, isDriver: true, driverLicenseNumber: 'L-1', driverLicenseExpiresAt: '2027-05-31' });
    await service.create(1, body, {});
    expect(repository.create.mock.calls[0][1].driverLicenseExpiresAt).toEqual(new Date('2027-05-31T00:00:00.000Z'));
  });

  it('rechaza sucursales inactivas o de otra empresa', async () => {
    repository.findBranch.mockResolvedValue(null);
    await expect(service.create(1, createEmployeeBody.parse(base), {})).rejects.toMatchObject({
      statusCode: 400, details: { fields: ['branchId'] },
    });
  });

  it('rechaza un miembro de otra empresa o inactivo', async () => {
    repository.findMembership.mockResolvedValue({ id: 5, status: 'SUSPENDED' });
    await expect(service.create(1, createEmployeeBody.parse({ ...base, membershipId: 5 }), {}))
      .rejects.toMatchObject({ details: { fields: ['membershipId'] } });
  });

  it('impide vincular el mismo usuario a dos empleados (RN-EMP-001)', async () => {
    repository.findConflicts.mockResolvedValue({ duiOwner: null, membershipOwner: { id: 3, code: 'EMP-000003' } });
    await expect(service.create(1, createEmployeeBody.parse({ ...base, membershipId: 5 }), {}))
      .rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('EMP-000003') });
  });

  it('rechaza DUI duplicado en la empresa', async () => {
    repository.findConflicts.mockResolvedValue({ duiOwner: { id: 3, code: 'EMP-000003' }, membershipOwner: null });
    await expect(service.create(1, createEmployeeBody.parse({ ...base, dui: '00016297-5' }), {}))
      .rejects.toMatchObject({ statusCode: 409, details: { fields: ['dui'] } });
  });

  it('no permite marcar como conductor sin licencia al actualizar', async () => {
    const body = updateEmployeeBody.parse({ isDriver: true, expectedUpdatedAt: '2026-12-01T00:00:00.000Z' });
    await expect(service.update(1, 7, body, {})).rejects.toMatchObject({ statusCode: 400 });
  });

  it('devuelve 404 para empleados de otra empresa', async () => {
    repository.find.mockResolvedValue(null);
    await expect(service.get(2, 7)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('detecta escrituras obsoletas', async () => {
    repository.update.mockResolvedValue(null);
    await expect(service.changeStatus(1, 7, { isActive: false, expectedUpdatedAt: '2026-11-01T00:00:00.000Z' }, {}))
      .rejects.toMatchObject({ statusCode: 409, details: { reason: 'STALE_WRITE' } });
  });

  it('no desactiva al responsable de vehículos activos', async () => {
    repository.countActiveVehiclesResponsible.mockResolvedValue(2);
    await expect(service.changeStatus(1, 7, { isActive: false, expectedUpdatedAt: '2026-12-01T00:00:00.000Z' }, {}))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(repository.update).not.toHaveBeenCalled();
  });
});

describe('employee schemas', () => {
  it('normaliza el DUI y rechaza dígitos verificadores inválidos', () => {
    expect(createEmployeeBody.parse({ ...base, dui: '000162975' }).dui).toBe('00016297-5');
    expect(createEmployeeBody.safeParse({ ...base, dui: '00016297-4' }).success).toBe(false);
  });
});

describe('RN-EMP-002 disponibilidad del conductor', () => {
  const driver = stored({ isDriver: true, driverLicenseExpiresAt: new Date('2026-12-03T00:00:00Z') });
  it('acepta licencias vigentes el mismo día del vencimiento', () => {
    expect(driverAvailabilityError(driver, new Date('2026-12-03T22:00:00Z'))).toBeNull();
  });
  it('rechaza licencia vencida, no conductor o inactivo', () => {
    expect(driverAvailabilityError(driver, new Date('2026-12-04T08:00:00Z'))).toMatch(/vencida/);
    expect(driverAvailabilityError({ ...driver, isDriver: false })).toMatch(/conductor/);
    expect(driverAvailabilityError({ ...driver, isActive: false })).toMatch(/inactivo/);
    expect(driverAvailabilityError(null)).toMatch(/no existe/);
  });
});
