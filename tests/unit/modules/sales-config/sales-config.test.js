import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildControlNumber, reserveDocumentNumber } from '../../../../src/modules/sales-config/sales-documents.js';
import { createPointsOfSaleService } from '../../../../src/modules/sales-config/points-of-sale.service.js';
import { createSalesSettingsService } from '../../../../src/modules/sales-config/sales-settings.js';
import { updatePointOfSaleBody } from '../../../../src/modules/sales-config/points-of-sale.schemas.js';

const updatedAt = new Date('2026-12-01T00:00:00.000Z');
const tx = (operation) => operation({ tx: true });

describe('documentos DTE', () => {
  it('arma el número de control de 31 caracteres', () => {
    const value = buildControlNumber('CCF', 'M001', 'P001', 42n);
    expect(value).toBe('DTE-03-M001P001-000000000000042');
    expect(value).toHaveLength(31);
    expect(buildControlNumber('FEX', 'M001', 'P002', 1)).toBe('DTE-11-M001P002-000000000000001');
    expect(() => buildControlNumber('XX', 'M001', 'P001', 1)).toThrow();
  });
  it('reserva el correlativo con bloqueo e incrementa (RN-VEN-006)', async () => {
    const client = { $queryRaw: vi.fn().mockResolvedValue([{ id: 3, nextNumber: 7n }]), documentSequence: { update: vi.fn() } };
    await expect(reserveDocumentNumber(client, 1, 2, 'FCF')).resolves.toBe(7n);
    expect(client.documentSequence.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { nextNumber: 8n } });
    client.$queryRaw.mockResolvedValue([]);
    await expect(reserveDocumentNumber(client, 1, 2, 'FCF')).rejects.toMatchObject({ statusCode: 409 });
  });
  it('normaliza los códigos MH a mayúsculas de 4 caracteres', () => {
    expect(updatePointOfSaleBody.parse({ mhEstablishmentCode: 'm001', expectedUpdatedAt: updatedAt.toISOString() }).mhEstablishmentCode).toBe('M001');
    expect(() => updatePointOfSaleBody.parse({ mhPointOfSaleCode: 'P1', expectedUpdatedAt: updatedAt.toISOString() })).toThrow();
  });
});

describe('points of sale service', () => {
  let repository;
  let service;
  beforeEach(() => {
    repository = {
      findBranch: vi.fn().mockResolvedValue({ id: 1, status: 'ACTIVE' }),
      findWarehouse: vi.fn().mockResolvedValue({ id: 4, branchId: 1, isActive: true }),
      create: vi.fn().mockImplementation((companyId, data) => ({ id: 9, companyId, ...data })),
      find: vi.fn().mockResolvedValue({ id: 9, branchId: 1, defaultWarehouseId: 4, updatedAt }),
      findSequence: vi.fn().mockResolvedValue({ id: 3, nextNumber: 10n, updatedAt }),
      updateSequence: vi.fn().mockImplementation((companyId, id, expected, data) => ({ id, nextNumber: data.nextNumber ?? 10n })),
    };
    service = createPointsOfSaleService({ repository, entityChangeService: { record: vi.fn() }, runInTransaction: tx, generateCode: vi.fn().mockResolvedValue('PV-000001') });
  });
  it('crea el punto de venta con sus correlativos FCF, CCF, FEX y NR', async () => {
    const created = await service.create(7, { branchId: 1, name: 'Caja 1', mhEstablishmentCode: 'M001', mhPointOfSaleCode: 'P001', defaultWarehouseId: 4 }, {});
    expect(created.code).toBe('PV-000001');
    expect(repository.create.mock.calls[0][2]).toEqual(['FCF', 'CCF', 'FEX', 'NR']);
  });
  it('exige que el almacén pertenezca a la sucursal (RN-VEN-001)', async () => {
    repository.findWarehouse.mockResolvedValue({ id: 4, branchId: 2, isActive: true });
    await expect(service.create(7, { branchId: 1, name: 'Caja', mhEstablishmentCode: 'M001', mhPointOfSaleCode: 'P001', defaultWarehouseId: 4 }, {})).rejects.toThrow(/branch/);
  });
  it('el correlativo solo avanza', async () => {
    await expect(service.updateSequence(7, 9, 'FCF', { nextNumber: 5, expectedUpdatedAt: updatedAt.toISOString() }, {})).rejects.toMatchObject({ statusCode: 400 });
    const updated = await service.updateSequence(7, 9, 'FCF', { nextNumber: 500, expectedUpdatedAt: updatedAt.toISOString() }, {});
    expect(updated.nextNumber).toBe('500');
  });
});

describe('sales settings service', () => {
  it('provisiona valores por defecto y actualiza con control de concurrencia', async () => {
    const settings = { id: 1, companyId: 7, minimumMarginPercent: 20, updatedAt };
    const client = { salesSettings: { upsert: vi.fn().mockResolvedValue(settings), updateMany: vi.fn().mockResolvedValue({ count: 0 }), findUnique: vi.fn() } };
    const service = createSalesSettingsService({ prisma: client, entityChangeService: { record: vi.fn() }, runInTransaction: (operation) => operation(client) });
    await expect(service.minimumMarginPercent(7)).resolves.toBe(20);
    await expect(service.update(7, { vatRate: 0.13, expectedUpdatedAt: updatedAt.toISOString() }, {})).rejects.toMatchObject({ statusCode: 409 });
  });
});
