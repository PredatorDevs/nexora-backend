import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { createInventoryService, requiredLabels } from '../../../src/modules/inventory/inventory.service.js';

vi.mock('../../../src/modules/inventory/inventory-label-pdf.js', () => ({
  createInventoryLabelsPdf: vi.fn().mockResolvedValue(Buffer.from('pdf')),
}));

const d = (value) => new Prisma.Decimal(value);
const purchase = (overrides = {}) => ({
  id: 9,
  code: 'C-000009',
  companyId: 3,
  warehouseId: 7,
  status: 'VERIFIED',
  costingMode: 'DIRECT',
  purchaseDate: new Date('2026-10-20T12:00:00.000Z'),
  updatedAt: new Date('2026-10-21T12:00:00.000Z'),
  exchangeRate: d(1),
  supplier: { id: 2, code: 'SUP-1', name: 'Proveedor' },
  warehouse: { id: 7, code: 'WH-1', name: 'Principal' },
  retaceos: [],
  details: [{
    id: 15,
    lineNumber: 1,
    productId: 4,
    productUnitId: 11,
    quantityReceived: d(2),
    subtotal: d(20),
    productUnit: { id: 11, code: 'CAJ', name: 'Caja' },
    product: {
      id: 4,
      internalCode: 'PRD-000004',
      name: 'Producto',
      purchaseUnitId: 11,
      saleUnitId: 12,
      purchaseToSaleFactor: d(6),
      saleUnit: { id: 12, code: 'U', name: 'Unidad' },
    },
  }],
  ...overrides,
});

function setup(value) {
  const repository = {
    eligibleReceipts: vi.fn().mockResolvedValue([value]),
    findReceipt: vi.fn().mockResolvedValue(value),
    createLot: vi.fn().mockImplementation(async (data) => ({ id: 31, ...data })),
    createMovement: vi.fn().mockResolvedValue({ id: 41n }),
    lockCostAverage: vi.fn().mockResolvedValue({
      quantityOnHand: d(8), inventoryValue: d(24), averageUnitCost: d(3),
    }),
    updateCostAverage: vi.fn().mockResolvedValue({}),
    lockLot: vi.fn().mockResolvedValue({
      id: 31, companyId: 3, productId: 4, status: 'AVAILABLE',
      stockQuantity: d(12), unitCost: d(2), locationDetails: [{ quantity: d(3) }],
      product: { internalCode: 'PRD-000004' },
      purchaseDetail: { purchase: { id: 9, warehouseId: 7 } },
    }),
    findLocation: vi.fn().mockResolvedValue({ id: 21, warehouseId: 7, code: 'A-1-1-1' }),
    upsertLocationBalance: vi.fn().mockResolvedValue({}),
    findLot: vi.fn().mockResolvedValue({ id: 31, code: 'LOT-000031', stockQuantity: d(12) }),
    sumGeneratedLabels: vi.fn().mockResolvedValue(12),
    createLabelPrint: vi.fn().mockResolvedValue({}),
    listStock: vi.fn().mockResolvedValue({ items: [{ id: 1 }], total: 1 }),
    listKardex: vi.fn().mockResolvedValue({
      items: [{ id: 41n, reversalOfMovementId: 40n }], total: 1,
    }),
    listCosts: vi.fn().mockResolvedValue({ items: [{ id: 1 }], total: 1 }),
  };
  const service = createInventoryService({
    repository,
    runInTransaction: (operation) => operation({ transaction: true }),
    generateCode: vi.fn().mockResolvedValue('LOT-000001'),
  });
  return { repository, service };
}

describe('inventory service', () => {
  it('posts a direct receipt in the stock unit and updates weighted cost', async () => {
    const { repository, service } = setup(purchase());
    const result = await service.postReceipt(3, 9, {
      expectedUpdatedAt: '2026-10-21T12:00:00.000Z',
    }, { actorUserId: 5 });

    expect(result.lots).toHaveLength(1);
    expect(repository.createLot).toHaveBeenCalledWith(expect.objectContaining({
      code: 'LOT-000001', stockQuantity: d(12), totalCost: d(20),
      unitCost: d('1.666667'), stockUnitId: 12, status: 'AVAILABLE',
    }), expect.anything());
    expect(repository.createMovement).toHaveBeenCalledWith(expect.objectContaining({
      movementType: 'PURCHASE_RECEIPT', quantityIn: d(12), referenceId: 9,
    }), expect.anything());
    expect(repository.updateCostAverage).toHaveBeenCalledWith(3, 4, {
      quantityOnHand: d(20), inventoryValue: d(44), averageUnitCost: d(2.2),
    }, expect.anything());
  });

  it('blocks imported receipts until their retaceo is closed', async () => {
    const { service } = setup(purchase({ costingMode: 'LANDED_COST' }));
    await expect(service.postReceipt(3, 9, {
      expectedUpdatedAt: '2026-10-21T12:00:00.000Z',
    }, { actorUserId: 5 })).rejects.toMatchObject({
      message: expect.stringContaining('retaceo cerrado'),
    });
  });

  it('uses the landed cost of the closed retaceo', async () => {
    const value = purchase({
      costingMode: 'LANDED_COST',
      retaceos: [{
        id: 2, code: 'RTC-000002', status: 'CLOSED',
        details: [{ purchaseDetailId: 15, totalCost: d(36), unitCost: d(18) }],
      }],
    });
    const { repository, service } = setup(value);
    await service.postReceipt(3, 9, {
      expectedUpdatedAt: '2026-10-21T12:00:00.000Z',
    }, { actorUserId: 5 });
    expect(repository.createLot).toHaveBeenCalledWith(expect.objectContaining({
      totalCost: d(36), unitCost: d(3),
    }), expect.anything());
  });

  it('marks an already posted receipt as unavailable', async () => {
    const value = purchase({ details: [] });
    const { service } = setup(value);
    const [item] = await service.eligibleReceipts(3, {});
    expect(item).toMatchObject({ eligible: false, pendingLines: 0 });
  });

  it('assigns only the unlocated quantity and records a balanced putaway', async () => {
    const { repository, service } = setup(purchase());
    await service.assignLocation(3, 31, { locationId: 21, quantity: 4 }, { actorUserId: 5 });
    expect(repository.upsertLocationBalance).toHaveBeenCalledWith(3, 31, 21, d(4), expect.anything());
    expect(repository.createMovement).toHaveBeenNthCalledWith(1, expect.objectContaining({
      movementType: 'TRANSFER_OUT', quantityOut: d(4), locationId: null,
    }), expect.anything());
    expect(repository.createMovement).toHaveBeenNthCalledWith(2, expect.objectContaining({
      movementType: 'TRANSFER_IN', quantityIn: d(4), locationId: 21,
    }), expect.anything());
  });

  it('rejects assignments greater than the quantity pending location', async () => {
    const { repository, service } = setup(purchase());
    await expect(service.assignLocation(3, 31, {
      locationId: 21, quantity: 10,
    }, { actorUserId: 5 })).rejects.toMatchObject({
      message: expect.stringContaining('Solo quedan 9'),
    });
    expect(repository.upsertLocationBalance).not.toHaveBeenCalled();
  });

  it('requires one label per base unit, rounding fractions up', () => {
    expect(requiredLabels({ stockQuantity: d(12) })).toBe(12);
    expect(requiredLabels({ stockQuantity: d('2.5') })).toBe(3);
  });

  it('blocks location assignment until every label has been generated', async () => {
    const { repository, service } = setup(purchase());
    repository.sumGeneratedLabels.mockResolvedValue(5);
    await expect(service.assignLocation(3, 31, {
      locationId: 21, quantity: 4,
    }, { actorUserId: 5 })).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('faltan 7 de 12'),
    });
    expect(repository.upsertLocationBalance).not.toHaveBeenCalled();
    expect(repository.createMovement).not.toHaveBeenCalled();
  });

  it('completes pending labels without a reason and caps them at the pending amount', async () => {
    const { repository, service } = setup(purchase());
    repository.sumGeneratedLabels.mockResolvedValue(5);
    await expect(service.printLabels(3, 31, { quantity: 8 }, { actorUserId: 5 }))
      .rejects.toMatchObject({ message: expect.stringContaining('Solo faltan 7') });
    await service.printLabels(3, 31, { quantity: 7, reprintReason: 'ignorado' }, { actorUserId: 5 });
    expect(repository.createLabelPrint).toHaveBeenCalledWith(expect.objectContaining({
      quantityPrinted: 7, reprintReason: null,
    }));
  });

  it('requires a reason to reprint once all labels exist', async () => {
    const { repository, service } = setup(purchase());
    await expect(service.printLabels(3, 31, { quantity: 1 }, { actorUserId: 5 }))
      .rejects.toMatchObject({ statusCode: 400 });
    await service.printLabels(3, 31, { quantity: 1, reprintReason: 'Viñeta dañada' }, { actorUserId: 5 });
    expect(repository.createLabelPrint).toHaveBeenCalledWith(expect.objectContaining({
      reprintReason: 'Viñeta dañada',
    }));
  });

  it('serializes bigint movement identifiers in Kardex responses', async () => {
    const { service } = setup(purchase());
    const result = await service.listKardex(3, {
      page: 1, pageSize: 20, sortBy: 'movementDate', sortOrder: 'desc',
    });
    expect(result.movements[0]).toMatchObject({
      id: '41', reversalOfMovementId: '40',
    });
  });
});
