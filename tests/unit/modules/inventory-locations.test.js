import { describe, expect, it, vi } from 'vitest';
import {
  flattenLocation, warehouseInventoryLocationId, withInventoryLocation,
} from '../../../src/modules/inventory/inventory-locations.js';
import { createInventoryRepository } from '../../../src/modules/inventory/inventory.repository.js';
import { createInventoryAdjustmentsRepository } from '../../../src/modules/inventory-adjustments/inventory-adjustments.repository.js';
import { createLocationsRepository } from '../../../src/modules/locations/locations.repository.js';

const clientWith = (found = { id: 90 }) => ({
  inventoryLocation: { findFirst: vi.fn().mockResolvedValue(found), create: vi.fn(), createMany: vi.fn(), updateMany: vi.fn() },
  inventoryLocationDetail: { upsert: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  inventoryMovement: { create: vi.fn() },
});

describe('ubicaciones de inventario unificadas (Etapa 2)', () => {
  it('resuelve la ubicación de inventario WAREHOUSE dentro de la empresa', async () => {
    const client = clientWith();
    await expect(warehouseInventoryLocationId(client, 3, 21)).resolves.toBe(90);
    expect(client.inventoryLocation.findFirst).toHaveBeenCalledWith({
      where: { companyId: 3, locationId: 21, locationType: 'WAREHOUSE' }, select: { id: true },
    });
  });

  it('responde 404 si la ubicación no tiene ubicación de inventario (otra empresa)', async () => {
    await expect(warehouseInventoryLocationId(clientWith(null), 3, 21)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('traduce locationId a inventoryLocationId y conserva la zona de recepción como nula', async () => {
    const client = clientWith();
    await expect(withInventoryLocation(client, { companyId: 3, locationId: 21, quantityIn: 1 }))
      .resolves.toEqual({ companyId: 3, inventoryLocationId: 90, quantityIn: 1 });
    await expect(withInventoryLocation(client, { companyId: 3, locationId: null }))
      .resolves.toEqual({ companyId: 3, inventoryLocationId: null });
    await expect(withInventoryLocation(client, { companyId: 3 })).resolves.toEqual({ companyId: 3 });
  });

  it('mantiene la forma de respuesta previa con location y locationId', () => {
    expect(flattenLocation({ id: 1, inventoryLocation: { id: 90, location: { id: 21, code: 'A-1' } } }))
      .toEqual({ id: 1, inventoryLocationId: 90, locationType: null, locationId: 21, location: { id: 21, code: 'A-1' }, vehicle: null });
    expect(flattenLocation(null)).toBeNull();
  });

  it('el repositorio de inventario escribe saldos y movimientos por inventory_location_id', async () => {
    const client = clientWith();
    const repository = createInventoryRepository(client);
    await repository.upsertLocationBalance(3, 31, 21, 4, client);
    expect(client.inventoryLocationDetail.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { companyId_inventoryLotId_inventoryLocationId: { companyId: 3, inventoryLotId: 31, inventoryLocationId: 90 } },
      create: { companyId: 3, inventoryLotId: 31, inventoryLocationId: 90, quantity: 4 },
    }));
    await repository.createMovement({ companyId: 3, locationId: 21, movementType: 'TRANSFER_IN' }, client);
    expect(client.inventoryMovement.create).toHaveBeenCalledWith({
      data: { companyId: 3, inventoryLocationId: 90, movementType: 'TRANSFER_IN' },
    });
  });

  it('los ajustes descuentan saldo sobre la ubicación de inventario', async () => {
    const client = clientWith();
    await createInventoryAdjustmentsRepository(client).decrementBalance(3, 31, 21, 2, client);
    expect(client.inventoryLocationDetail.updateMany).toHaveBeenCalledWith({
      where: { companyId: 3, inventoryLotId: 31, inventoryLocationId: 90, quantity: { gte: 2 } },
      data: { quantity: { decrement: 2 } },
    });
  });

  it('crear una ubicación física crea su ubicación de inventario WAREHOUSE', async () => {
    const client = { ...clientWith(), location: { create: vi.fn().mockResolvedValue({ id: 21, isActive: true }) } };
    await createLocationsRepository(client).create(3, { warehouseId: 7, code: 'LOC-000001' }, client);
    expect(client.inventoryLocation.create).toHaveBeenCalledWith({
      data: { companyId: 3, locationType: 'WAREHOUSE', locationId: 21, isActive: true },
    });
  });

  it('desactivar una ubicación física desactiva su ubicación de inventario', async () => {
    const client = {
      ...clientWith(),
      location: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), findFirst: vi.fn().mockResolvedValue({ id: 21 }) },
    };
    await createLocationsRepository(client).update(3, 21, new Date(), { isActive: false }, client);
    expect(client.inventoryLocation.updateMany).toHaveBeenCalledWith({
      where: { companyId: 3, locationId: 21 }, data: { isActive: false },
    });
  });
});
