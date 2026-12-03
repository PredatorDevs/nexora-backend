import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVehicleBody } from '../../../../src/modules/vehicles/vehicles.schemas.js';
import { createVehiclesService } from '../../../../src/modules/vehicles/vehicles.service.js';
import { createVehiclesRepository } from '../../../../src/modules/vehicles/vehicles.repository.js';

const body = createVehicleBody.parse({
  plate: 'p123 - 456', brand: 'Toyota', model: 'Hilux', vehicleType: 'PICKUP', baseWarehouseId: 4,
});
const stored = (extra = {}) => ({
  id: 8, companyId: 1, code: 'VEH-000001', ...body, isActive: true,
  updatedAt: new Date('2026-12-01T00:00:00Z'), createdAt: new Date(), ...extra,
});

describe('vehicles service', () => {
  let repository;
  let service;
  beforeEach(() => {
    repository = {
      findWarehouse: vi.fn().mockResolvedValue({ id: 4, isActive: true }),
      findEmployee: vi.fn().mockResolvedValue({ id: 7, isActive: true }),
      findByPlate: vi.fn().mockResolvedValue(null),
      countActiveUsage: vi.fn().mockResolvedValue({ inTransitStock: 0, activeTransfers: 0, activeDeliveries: 0 }),
      find: vi.fn().mockResolvedValue(stored()),
      create: vi.fn().mockImplementation(async (companyId, data) => stored(data)),
      update: vi.fn().mockImplementation(async (c, i, e, data) => stored(data)),
    };
    service = createVehiclesService({
      repository,
      entityChangeService: { record: vi.fn() },
      runInTransaction: (operation) => operation({ tx: true }),
      generateCode: vi.fn().mockResolvedValue('VEH-000001'),
    });
  });

  it('normaliza la placa y crea el vehículo con código automático', async () => {
    expect(body.plate).toBe('P123-456');
    await service.create(1, body, {});
    expect(repository.create).toHaveBeenCalledWith(1, expect.objectContaining({ code: 'VEH-000001', plate: 'P123-456' }), { tx: true });
  });

  it('rechaza placas duplicadas en la empresa', async () => {
    repository.findByPlate.mockResolvedValue({ id: 2, code: 'VEH-000002' });
    await expect(service.create(1, body, {})).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining('VEH-000002') });
  });

  it('rechaza almacén base inactivo o de otra empresa', async () => {
    repository.findWarehouse.mockResolvedValue(null);
    await expect(service.create(1, body, {})).rejects.toMatchObject({ details: { fields: ['baseWarehouseId'] } });
  });

  it('rechaza responsable inactivo', async () => {
    repository.findEmployee.mockResolvedValue({ id: 7, isActive: false });
    await expect(service.create(1, { ...body, responsibleEmployeeId: 7 }, {}))
      .rejects.toMatchObject({ details: { fields: ['responsibleEmployeeId'] } });
  });

  it('no desactiva un vehículo con uso activo', async () => {
    repository.countActiveUsage.mockResolvedValue({ inTransitStock: 3, activeTransfers: 0, activeDeliveries: 0 });
    await expect(service.changeStatus(1, 8, { isActive: false, expectedUpdatedAt: '2026-12-01T00:00:00.000Z' }, {}))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('devuelve 404 para vehículos de otra empresa', async () => {
    repository.find.mockResolvedValue(null);
    await expect(service.get(2, 8)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('vehicles repository', () => {
  const client = () => ({
    vehicle: {
      create: vi.fn().mockResolvedValue({ id: 8 }),
      findFirst: vi.fn().mockResolvedValue({ id: 8 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    vehicleLocation: { create: vi.fn().mockResolvedValue({ id: 15 }), updateMany: vi.fn() },
    inventoryLocation: { create: vi.fn(), updateMany: vi.fn() },
  });

  it('crea la ubicación de vehículo y su ubicación de inventario VEHICLE en la misma transacción', async () => {
    const tx = client();
    await createVehiclesRepository({}).create(1, { code: 'VEH-000001', baseWarehouseId: 4 }, tx);
    expect(tx.vehicleLocation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { companyId: 1, vehicleId: 8, warehouseId: 4 },
    }));
    expect(tx.inventoryLocation.create).toHaveBeenCalledWith({
      data: { companyId: 1, locationType: 'VEHICLE', vehicleLocationId: 15 },
    });
  });

  it('sincroniza almacén base y estado con sus ubicaciones', async () => {
    const tx = client();
    await createVehiclesRepository({}).update(1, 8, new Date(), { baseWarehouseId: 6, isActive: false }, tx);
    expect(tx.vehicleLocation.updateMany).toHaveBeenCalledWith({
      where: { companyId: 1, vehicleId: 8 }, data: { warehouseId: 6, isActive: false },
    });
    expect(tx.inventoryLocation.updateMany).toHaveBeenCalledWith({
      where: { companyId: 1, vehicleLocation: { vehicleId: 8 } }, data: { isActive: false },
    });
  });
});
