import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProductPricesService, marginPercent } from '../../../../src/modules/pricing/product-prices.service.js';
import { createPriceListsService } from '../../../../src/modules/pricing/price-lists.service.js';
import { provisionDefaultPriceList } from '../../../../src/modules/pricing/default-price-list.js';

const d = (value) => new Prisma.Decimal(value);
const updatedAt = new Date('2026-12-01T00:00:00.000Z');
const context = { actorUserId: 3 };
const tx = (operation) => operation({ tx: true });

describe('marginPercent', () => {
  it('calcula el margen sobre el costo y es nulo sin costo', () => {
    expect(marginPercent(12.5, 10).toString()).toBe('25');
    expect(marginPercent(8, 10).toString()).toBe('-20');
    expect(marginPercent(10, 0)).toBeNull();
  });
});

describe('product prices service', () => {
  let repository;
  let service;
  beforeEach(() => {
    repository = {
      findPriceList: vi.fn().mockResolvedValue({ id: 1, isActive: true }),
      findProduct: vi.fn().mockResolvedValue({ id: 5, isActive: true }),
      lockListProduct: vi.fn(),
      findPending: vi.fn().mockResolvedValue(null),
      averageCost: vi.fn().mockResolvedValue(d(10)),
      create: vi.fn().mockImplementation((data) => ({ id: 20, ...data })),
      createMany: vi.fn(),
      find: vi.fn(),
      supersedeApproved: vi.fn(),
      transition: vi.fn().mockResolvedValue({ count: 1 }),
      findProducts: vi.fn(),
      findOpenPrices: vi.fn().mockResolvedValue([]),
    };
    service = createProductPricesService({ repository, entityChangeService: { record: vi.fn() }, runInTransaction: tx });
  });

  it('propone en PENDING_APPROVAL con costo de referencia y margen', async () => {
    const created = await service.propose(7, { priceListId: 1, productId: 5, unitPrice: 15, confirmBelowCost: false }, context);
    expect(created).toMatchObject({ status: 'PENDING_APPROVAL', requestedByUserId: 3, belowCostConfirmed: false });
    expect(created.referenceCost.toString()).toBe('10');
    expect(created.marginPercent.toString()).toBe('50');
    expect(created.minUnitPrice.toString()).toBe('15');
  });
  it('exige confirmación explícita bajo el costo (RN-PRE-002)', async () => {
    await expect(service.propose(7, { priceListId: 1, productId: 5, unitPrice: 8, confirmBelowCost: false }, context))
      .rejects.toMatchObject({ statusCode: 400, details: expect.objectContaining({ reason: 'BELOW_COST' }) });
    const created = await service.propose(7, { priceListId: 1, productId: 5, unitPrice: 8, confirmBelowCost: true }, context);
    expect(created.belowCostConfirmed).toBe(true);
  });
  it('rechaza una segunda propuesta pendiente y listas inactivas', async () => {
    repository.findPending.mockResolvedValue({ id: 2 });
    await expect(service.propose(7, { priceListId: 1, productId: 5, unitPrice: 15 }, context)).rejects.toMatchObject({ statusCode: 409 });
    repository.findPriceList.mockResolvedValue({ id: 1, isActive: false });
    await expect(service.propose(7, { priceListId: 1, productId: 5, unitPrice: 15 }, context)).rejects.toMatchObject({ statusCode: 400 });
  });
  it('al aprobar reemplaza el precio vigente en la misma transacción (RN-PRE-001)', async () => {
    repository.find.mockResolvedValue({ id: 20, priceListId: 1, productId: 5, status: 'PENDING_APPROVAL', updatedAt });
    await service.approve(7, 20, { expectedUpdatedAt: updatedAt.toISOString() }, context);
    expect(repository.lockListProduct).toHaveBeenCalledWith(7, 1, 5, { tx: true });
    expect(repository.supersedeApproved).toHaveBeenCalledWith(7, 1, 5, expect.any(Date), { tx: true });
    expect(repository.transition).toHaveBeenCalledWith(7, 20, updatedAt, expect.objectContaining({ status: 'APPROVED', approvedByUserId: 3 }), { tx: true });
  });
  it('no aprueba propuestas que ya no están pendientes y detecta concurrencia', async () => {
    repository.find.mockResolvedValue({ id: 20, priceListId: 1, productId: 5, status: 'APPROVED', updatedAt });
    await expect(service.approve(7, 20, { expectedUpdatedAt: updatedAt.toISOString() }, context)).rejects.toMatchObject({ statusCode: 409 });
    repository.find.mockResolvedValue({ id: 20, priceListId: 1, productId: 5, status: 'PENDING_APPROVAL', updatedAt });
    repository.transition.mockResolvedValue({ count: 0 });
    await expect(service.approve(7, 20, { expectedUpdatedAt: updatedAt.toISOString() }, context)).rejects.toMatchObject({ statusCode: 409 });
  });
  it('rechaza con motivo', async () => {
    repository.find.mockResolvedValue({ id: 20, status: 'PENDING_APPROVAL', updatedAt });
    await service.reject(7, 20, { expectedUpdatedAt: updatedAt.toISOString(), reason: 'Muy alto' }, context);
    expect(repository.transition).toHaveBeenCalledWith(7, 20, updatedAt, expect.objectContaining({ status: 'REJECTED', rejectionReason: 'Muy alto', rejectedByUserId: 3 }), { tx: true });
  });
  it('propuesta masiva sobre costo omite pendientes, sin costo y bajo costo (RN-PRE-005)', async () => {
    repository.findProducts.mockResolvedValue([
      { id: 1, internalCode: 'A', inventoryCostAverages: [{ averageUnitCost: d(10) }] },
      { id: 2, internalCode: 'B', inventoryCostAverages: [] },
      { id: 3, internalCode: 'C', inventoryCostAverages: [{ averageUnitCost: d(4) }] },
      { id: 4, internalCode: 'D', inventoryCostAverages: [{ averageUnitCost: d(4) }] },
    ]);
    repository.findOpenPrices.mockResolvedValue([{ productId: 3, status: 'PENDING_APPROVAL' }]);
    const result = await service.bulkPropose(7, { priceListId: 1, basis: 'COST', percent: 25, minPriceDiscountPercent: 10, decimals: 2, confirmBelowCost: false }, context);
    expect(result.created).toBe(2);
    expect(result.skipped.map((x) => x.reason)).toEqual(['NO_COST', 'PENDING_EXISTS']);
    const [rows] = repository.createMany.mock.calls[0];
    expect(rows[0].unitPrice.toString()).toBe('12.5');
    expect(rows[0].minUnitPrice.toString()).toBe('11.25');
    const below = await service.bulkPropose(7, { priceListId: 1, basis: 'COST', percent: -20, minPriceDiscountPercent: 0, decimals: 2, confirmBelowCost: false }, context);
    expect(below.skipped.filter((x) => x.reason === 'BELOW_COST')).toHaveLength(2);
  });
  it('el catálogo señala márgenes bajo el mínimo y bajo el costo (RN-PRE-003)', async () => {
    repository.findProducts.mockResolvedValue([
      { id: 1, internalCode: 'A', inventoryCostAverages: [{ averageUnitCost: d(10) }] },
      { id: 2, internalCode: 'B', inventoryCostAverages: [{ averageUnitCost: d(10) }] },
      { id: 3, internalCode: 'C', inventoryCostAverages: [] },
    ]);
    repository.findOpenPrices.mockResolvedValue([
      { productId: 1, status: 'APPROVED', unitPrice: d(11) },
      { productId: 2, status: 'APPROVED', unitPrice: d(15) },
    ]);
    const result = await service.catalog(7, { priceListId: 1, page: 1, pageSize: 50, minimumMarginPercent: 20, onlyBelowMinimum: true });
    expect(result.rows.map((row) => row.product.id)).toEqual([1]);
    expect(result.summary).toMatchObject({ products: 3, withoutPrice: 1, belowMinimum: 1 });
  });
});

describe('price lists service', () => {
  it('protege la lista predeterminada y mantiene una sola', async () => {
    const repository = {
      find: vi.fn().mockResolvedValue({ id: 1, isDefault: true, isActive: true, updatedAt }),
      findDefault: vi.fn().mockResolvedValue({ id: 1, isDefault: true }),
      update: vi.fn().mockImplementation((companyId, id, expected, data) => ({ id, ...data })),
      lockCompanyLists: vi.fn(),
      create: vi.fn().mockImplementation((companyId, data) => ({ id: 2, ...data })),
    };
    const service = createPriceListsService({ repository, entityChangeService: { record: vi.fn() }, runInTransaction: tx, generateCode: vi.fn().mockResolvedValue('LP-000002') });
    await expect(service.changeStatus(7, 1, { isActive: false, expectedUpdatedAt: updatedAt.toISOString() }, context)).rejects.toMatchObject({ statusCode: 409 });
    const created = await service.create(7, { name: 'Mayoreo', isDefault: true }, context);
    expect(created).toMatchObject({ code: 'LP-000002', isDefault: true });
    expect(repository.update).toHaveBeenCalledWith(7, 1, null, { isDefault: false }, { tx: true });
  });
  it('provisiona la lista General una sola vez', async () => {
    const client = { priceList: { findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1 }), create: vi.fn().mockResolvedValue({ id: 1 }) } };
    await provisionDefaultPriceList(client, 7, vi.fn().mockResolvedValue('LP-000001'));
    await provisionDefaultPriceList(client, 7, vi.fn());
    expect(client.priceList.create).toHaveBeenCalledTimes(1);
    expect(client.priceList.create.mock.calls[0][0].data).toMatchObject({ name: 'General', isDefault: true, code: 'LP-000001' });
  });
});
