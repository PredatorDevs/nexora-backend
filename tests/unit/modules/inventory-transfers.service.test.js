import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createInventoryTransfersService, lineQuantities, nextReceivingStatus,
} from '../../../src/modules/inventory-transfers/inventory-transfers.service.js';
import {
  dispatchInventoryTransferBody, receiveInventoryTransferBody,
} from '../../../src/modules/inventory-transfers/inventory-transfers.schemas.js';

const d = (value) => new Prisma.Decimal(value);
const updatedAt = '2026-12-05T00:00:00.000Z';
const vehicle = {
  id: 8, code: 'VEH-000001', plate: 'P123-456', isActive: true,
  vehicleLocation: { id: 15, warehouseId: 7, inventoryLocation: { id: 99, isActive: true } },
};
const driver = {
  id: 4, code: 'EMP-000004', isActive: true, isDriver: true,
  driverLicenseExpiresAt: new Date('2030-01-01T00:00:00Z'),
};
const line = (extra = {}) => ({
  id: 51, lineNumber: 1, inventoryLotId: 31, sourceLocationId: 21, destinationLocationId: 22,
  quantityRequested: d(10), quantityDispatched: d(0), quantityReceived: d(0),
  quantityDiscrepancy: d(0), quantityWrittenOff: d(0), unitCost: d(2), discrepancyType: null,
  inventoryLot: { productId: 4, code: 'LOT-000031' }, sourceLocation: { code: 'A-1' }, ...extra,
});
const transfer = (extra = {}) => ({
  id: 70, code: 'TR-000001', transferType: 'TRANSFER', status: 'DRAFT',
  sourceWarehouseId: 7, destinationWarehouseId: 9, vehicleId: 8, driverEmployeeId: 4,
  vehicle, driver, transferDate: new Date('2026-12-05T00:00:00Z'), updatedAt: new Date(updatedAt),
  details: [line()], ...extra,
});

function setup(current = transfer()) {
  const repository = {
    find: vi.fn().mockResolvedValue(current),
    lock: vi.fn().mockResolvedValue(current),
    findWarehouse: vi.fn().mockResolvedValue({ id: 7 }),
    findVehicle: vi.fn().mockResolvedValue(vehicle),
    findDriver: vi.fn().mockResolvedValue(driver),
    findOverlapping: vi.fn().mockResolvedValue([]),
    findLocationBalance: vi.fn().mockResolvedValue({
      quantity: d(12), location: { isActive: true, warehouseId: 7 },
      inventoryLot: { status: 'AVAILABLE', unitCost: d(2), productId: 4 },
    }),
    findLocation: vi.fn().mockResolvedValue({ id: 22, warehouseId: 9 }),
    create: vi.fn().mockImplementation(async (data) => ({ id: 70, ...data, updatedAt: new Date(updatedAt), details: data.details.map((item, index) => ({ ...line(), ...item, id: 51 + index })) })),
    transition: vi.fn().mockResolvedValue({ count: 1 }),
    updateDetail: vi.fn().mockResolvedValue({ count: 1 }),
    decrementBalance: vi.fn().mockResolvedValue({ count: 1 }),
    incrementBalance: vi.fn().mockResolvedValue({}),
    decrementAt: vi.fn().mockResolvedValue({ count: 1 }),
    incrementAt: vi.fn().mockResolvedValue({}),
    createMovement: vi.fn().mockResolvedValue({}),
    lockCostAverage: vi.fn().mockResolvedValue({ quantityOnHand: d(20), inventoryValue: d(40) }),
    updateCostAverage: vi.fn().mockResolvedValue({}),
    listTransit: vi.fn().mockResolvedValue([]),
  };
  const service = createInventoryTransfersService({
    repository,
    runInTransaction: (operation) => operation({ tx: true }),
    generateCode: vi.fn().mockResolvedValue('TR-000001'),
  });
  return { repository, service };
}
const movements = (repository) => repository.createMovement.mock.calls.map(([data]) => data);

describe('cantidades de línea', () => {
  it('distingue lo recibible, lo no resuelto y lo físicamente en el vehículo', () => {
    const quantities = lineQuantities(line({ quantityDispatched: d(10), quantityReceived: d(6), quantityDiscrepancy: d(3), quantityWrittenOff: d(1) }));
    expect(quantities.receivable.toString()).toBe('1');
    expect(quantities.unresolved.toString()).toBe('2');
    expect(quantities.onVehicle.toString()).toBe('3');
  });

  it('calcula el estado tras recibir o resolver', () => {
    expect(nextReceivingStatus([line({ quantityDispatched: d(10), quantityReceived: d(10) })])).toBe('RECEIVED');
    expect(nextReceivingStatus([line({ quantityDispatched: d(10), quantityReceived: d(4) })])).toBe('PARTIALLY_RECEIVED');
    expect(nextReceivingStatus([line({ quantityDispatched: d(10), quantityReceived: d(8), quantityDiscrepancy: d(2) })])).toBe('WITH_DISCREPANCY');
    expect(nextReceivingStatus([line({ quantityDispatched: d(10), quantityReceived: d(8), quantityDiscrepancy: d(2), quantityWrittenOff: d(2) })])).toBe('RECEIVED');
  });
});

describe('inventory transfers service v1.1', () => {
  let ctx;
  beforeEach(() => { ctx = setup(); });

  it('crea un borrador con costo conservado y sin mover existencias', async () => {
    await ctx.service.create(3, {
      sourceWarehouseId: 7, destinationWarehouseId: 9, vehicleId: 8, driverEmployeeId: 4,
      details: [{ inventoryLotId: 31, sourceLocationId: 21, destinationLocationId: 22, quantity: 5 }],
    }, { actorUserId: 1 });
    const data = ctx.repository.create.mock.calls[0][0];
    expect(data).toMatchObject({ status: 'DRAFT', transferType: 'TRANSFER', vehicleId: 8, driverEmployeeId: 4 });
    expect(data.details[0]).toMatchObject({ quantityRequested: d(5), unitCost: d(2) });
    expect(ctx.repository.createMovement).not.toHaveBeenCalled();
  });

  it('autoriza solo con vehículo y conductor disponibles', async () => {
    ctx = setup(transfer({ vehicleId: null, driverEmployeeId: null }));
    await expect(ctx.service.authorize(3, 70, { expectedUpdatedAt: updatedAt }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('Asigna vehículo y conductor') });
    await ctx.service.authorize(3, 70, { expectedUpdatedAt: updatedAt, vehicleId: 8, driverEmployeeId: 4 }, { actorUserId: 1 });
    expect(ctx.repository.transition).toHaveBeenCalledWith(3, 70, new Date(updatedAt), ['DRAFT'],
      expect.objectContaining({ status: 'AUTHORIZED', vehicleId: 8, driverEmployeeId: 4 }), { tx: true });
  });

  it('rechaza conductor con licencia vencida a la fecha del traslado', async () => {
    ctx.repository.findDriver.mockResolvedValue({ ...driver, driverLicenseExpiresAt: new Date('2026-12-01T00:00:00Z') });
    await expect(ctx.service.authorize(3, 70, { expectedUpdatedAt: updatedAt }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('vencida') });
  });

  it('rechaza vehículo o conductor ocupados en otro traslado activo', async () => {
    ctx.repository.findOverlapping.mockResolvedValue([{ id: 71, code: 'TR-000002', vehicleId: 8, driverEmployeeId: 5 }]);
    await expect(ctx.service.authorize(3, 70, { expectedUpdatedAt: updatedAt }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('TR-000002') });
  });

  it('valida existencias al autorizar', async () => {
    ctx.repository.findLocationBalance.mockResolvedValue({ quantity: d(3) });
    await expect(ctx.service.authorize(3, 70, { expectedUpdatedAt: updatedAt }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('No hay existencia suficiente') });
  });

  it('despacha: origen OUT y vehículo IN, sin tocar el costo promedio', async () => {
    ctx = setup(transfer({ status: 'AUTHORIZED' }));
    await ctx.service.dispatch(3, 70, dispatchInventoryTransferBody.parse({ expectedUpdatedAt: updatedAt }), { actorUserId: 1 });
    expect(ctx.repository.decrementBalance).toHaveBeenCalledWith(3, 31, 21, d(10), { tx: true });
    expect(ctx.repository.incrementAt).toHaveBeenCalledWith(3, 31, 99, d(10), { tx: true });
    expect(movements(ctx.repository)).toEqual([
      expect.objectContaining({ movementType: 'TRANSFER_OUT', locationId: 21, warehouseId: 7, quantityOut: d(10) }),
      expect.objectContaining({ movementType: 'TRANSFER_IN', inventoryLocationId: 99, quantityIn: d(10) }),
    ]);
    expect(ctx.repository.updateDetail).toHaveBeenCalledWith(3, 51, { quantityDispatched: d(10) }, { tx: true });
    expect(ctx.repository.updateCostAverage).not.toHaveBeenCalled();
  });

  it('no despacha más de lo solicitado', async () => {
    ctx = setup(transfer({ status: 'AUTHORIZED' }));
    await expect(ctx.service.dispatch(3, 70, { expectedUpdatedAt: updatedAt, lines: [{ detailId: 51, quantity: 11 }] }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('más de lo solicitado') });
  });

  it('recepción parcial: vehículo OUT + destino IN y el resto queda en el vehículo', async () => {
    ctx = setup(transfer({ status: 'IN_TRANSIT', details: [line({ quantityDispatched: d(10) })] }));
    await ctx.service.receive(3, 70, receiveInventoryTransferBody.parse({
      expectedUpdatedAt: updatedAt, lines: [{ detailId: 51, quantity: 6 }],
    }), { actorUserId: 1 });
    expect(ctx.repository.decrementAt).toHaveBeenCalledWith(3, 31, 99, d(6), { tx: true });
    expect(ctx.repository.incrementBalance).toHaveBeenCalledWith(3, 31, 22, d(6), { tx: true });
    expect(movements(ctx.repository).map((item) => item.movementType)).toEqual(['TRANSFER_OUT', 'TRANSFER_IN']);
    expect(ctx.repository.transition.mock.calls[0][4]).toMatchObject({ status: 'PARTIALLY_RECEIVED' });
  });

  it('cierra como RECEIVED al completar la recepción', async () => {
    ctx = setup(transfer({ status: 'PARTIALLY_RECEIVED', details: [line({ quantityDispatched: d(10), quantityReceived: d(6) })] }));
    await ctx.service.receive(3, 70, { expectedUpdatedAt: updatedAt, lines: [{ detailId: 51, quantity: 4 }] }, { actorUserId: 1 });
    expect(ctx.repository.transition.mock.calls[0][4]).toMatchObject({ status: 'RECEIVED', receivedByUserId: 1 });
  });

  it('no recibe más de lo pendiente despachado', async () => {
    ctx = setup(transfer({ status: 'IN_TRANSIT', details: [line({ quantityDispatched: d(10), quantityReceived: d(8) })] }));
    await expect(ctx.service.receive(3, 70, { expectedUpdatedAt: updatedAt, lines: [{ detailId: 51, quantity: 3 }] }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('2 unidades pendientes') });
  });

  it('reporta un faltante sin darlo por recibido', async () => {
    ctx = setup(transfer({ status: 'PARTIALLY_RECEIVED', details: [line({ quantityDispatched: d(10), quantityReceived: d(8) })] }));
    await ctx.service.reportDiscrepancy(3, 70, {
      expectedUpdatedAt: updatedAt, reason: 'Faltan dos cajas', lines: [{ detailId: 51, quantity: 2, type: 'SHORTAGE' }],
    }, { actorUserId: 1 });
    expect(ctx.repository.updateDetail).toHaveBeenCalledWith(3, 51, expect.objectContaining({ quantityDiscrepancy: d(2), discrepancyType: 'SHORTAGE' }), { tx: true });
    expect(ctx.repository.transition.mock.calls[0][4]).toMatchObject({ status: 'WITH_DISCREPANCY' });
    expect(ctx.repository.createMovement).not.toHaveBeenCalled();
  });

  it('resuelve: baja del vehículo (ADJUSTMENT_OUT) y descuenta el costo global', async () => {
    ctx = setup(transfer({ status: 'WITH_DISCREPANCY', details: [line({ quantityDispatched: d(10), quantityReceived: d(8), quantityDiscrepancy: d(2), discrepancyType: 'SHORTAGE' })] }));
    await ctx.service.resolveDiscrepancy(3, 70, { expectedUpdatedAt: updatedAt, notes: 'Pérdida confirmada' }, { actorUserId: 1 });
    expect(ctx.repository.decrementAt).toHaveBeenCalledWith(3, 31, 99, d(2), { tx: true });
    expect(movements(ctx.repository)).toEqual([expect.objectContaining({ movementType: 'ADJUSTMENT_OUT', inventoryLocationId: 99, quantityOut: d(2) })]);
    expect(ctx.repository.updateCostAverage).toHaveBeenCalledWith(3, 4, expect.objectContaining({ quantityOnHand: d(18), inventoryValue: d(36) }), { tx: true });
    expect(ctx.repository.transition.mock.calls[0][4]).toMatchObject({ status: 'RECEIVED', resolvedByUserId: 1 });
  });

  it('cancela solo antes del despacho', async () => {
    ctx = setup(transfer({ status: 'IN_TRANSIT' }));
    await expect(ctx.service.cancel(3, 70, { expectedUpdatedAt: updatedAt, reason: 'Error' }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('después del despacho') });
  });

  it('las reubicaciones no siguen el flujo de traslado', async () => {
    ctx = setup(transfer({ transferType: 'RELOCATION', status: 'AUTHORIZED' }));
    await expect(ctx.service.dispatch(3, 70, { expectedUpdatedAt: updatedAt }, { actorUserId: 1 }))
      .rejects.toMatchObject({ message: expect.stringContaining('reubicaciones') });
  });

  it('reubica dentro de un almacén con dos movimientos y sin vehículo', async () => {
    ctx.repository.findLocation.mockResolvedValue({ id: 22, warehouseId: 7 });
    await ctx.service.relocate(3, {
      warehouseId: 7, reason: 'Reordenamiento',
      details: [{ inventoryLotId: 31, sourceLocationId: 21, destinationLocationId: 22, quantity: 4 }],
    }, { actorUserId: 1 });
    expect(ctx.repository.create.mock.calls[0][0]).toMatchObject({ transferType: 'RELOCATION' });
    expect(movements(ctx.repository).map((item) => item.movementType)).toEqual(['TRANSFER_OUT', 'TRANSFER_IN']);
  });

  it('reporta la mercancía en tránsito por vehículo, lote y traslado', async () => {
    ctx.repository.listTransit.mockResolvedValue([
      { ...line({ quantityDispatched: d(10), quantityReceived: d(4) }), inventoryTransfer: { id: 70, code: 'TR-000001', status: 'PARTIALLY_RECEIVED', vehicle, driver }, inventoryLot: { code: 'LOT-000031' } },
      { ...line({ id: 52, quantityDispatched: d(5), quantityReceived: d(5) }), inventoryTransfer: { id: 70, code: 'TR-000001', vehicle }, inventoryLot: { code: 'LOT-000032' } },
    ]);
    const rows = await ctx.service.transit(3, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ transferDetailId: 51, vehicle: { plate: 'P123-456' } });
    expect(rows[0].quantityOnVehicle.toString()).toBe('6');
  });
});
