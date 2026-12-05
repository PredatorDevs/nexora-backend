import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { allocate, createSaleInventory } from '../../../../src/modules/sales/sale-inventory.js';
import { createSalesService, customerSnapshot, mhPaymentCodes } from '../../../../src/modules/sales/sales.service.js';
import { hideCosts, serialize } from '../../../../src/modules/sales/sales.routes.js';
import { buildSaleDocument } from '../../../../src/modules/sales/sale-pdf.js';

const d = (value) => new Prisma.Decimal(value);
const updatedAt = new Date('2026-12-10T10:00:00.000Z');
const expectedUpdatedAt = updatedAt.toISOString();
const settings = {
  vatRate: '0.13', isLargeTaxpayer: false, withholdingRate: '0.01', perceptionRate: '0.01', withholdingThreshold: '100',
  finalConsumerIdThreshold: '25000', allowSaleBelowCost: false, quotationValidityDays: 15,
};
const sv = { abbreviation: 'SV', name: 'El Salvador' };
const taxpayer = {
  id: 5, code: 'CLI-000002', legalName: 'Cliente S.A.', isActive: true, isFinalConsumer: false, nrc: '123456', taxpayerType: 'MEDIUM',
  economicActivityId: 1, addressLine: 'Calle 1', country: sv, isWithholdingAgent: true, isVatExempt: false, priceListId: null,
  defaultPaymentCondition: 'CASH', creditDays: 0, documentType: 'NIT', documentNumber: '06141234567890',
};
const balance = (id, lot, quantity) => ({ balanceId: id, inventoryLotId: lot, inventoryLocationId: 100 + lot, locationId: 200 + lot, quantity: d(quantity), lotUnitCost: d(8) });

describe('asignación FIFO de lotes (RN-VEN-008)', () => {
  it('toma los lotes más antiguos primero', () => {
    const picks = allocate([balance(1, 1, 3), balance(2, 2, 10)], 5, null, 'L1');
    expect(picks.map((pick) => [pick.balance.inventoryLotId, pick.quantity.toString()])).toEqual([[1, '3'], [2, '2']]);
  });
  it('rechaza existencias insuficientes (RN-VEN-007)', () => {
    expect(() => allocate([balance(1, 1, 3)], 5, null, 'L1')).toThrow(/insufficient stock/);
  });
  it('acepta selección manual que sume la cantidad', () => {
    const picks = allocate([balance(1, 1, 3), balance(2, 2, 10)], 4, [{ inventoryLotId: 2, locationId: 202, quantity: 4 }], 'L1');
    expect(picks[0].balance.balanceId).toBe(2);
    expect(() => allocate([balance(1, 1, 3)], 4, [{ inventoryLotId: 1, locationId: 201, quantity: 3 }], 'L1')).toThrow(/add up/);
    expect(() => allocate([balance(1, 1, 3)], 4, [{ inventoryLotId: 1, locationId: 201, quantity: 4 }], 'L1')).toThrow(/no stock/);
  });
});

function inventoryRepository(overrides = {}) {
  return {
    lockAvailableBalances: vi.fn().mockResolvedValue([balance(1, 1, 3), balance(2, 2, 10)]),
    lockCostAverage: vi.fn().mockResolvedValue({ quantityOnHand: d(13), inventoryValue: d(130), averageUnitCost: d(10) }),
    decrementBalance: vi.fn().mockResolvedValue({ count: 1 }),
    incrementBalance: vi.fn(),
    updateCostAverage: vi.fn(),
    createMovement: vi.fn().mockImplementation(async () => ({ id: 77n })),
    createDelivery: vi.fn().mockResolvedValue({ id: 1 }),
    updateDetail: vi.fn(),
    updateSale: vi.fn(),
    activeDeliveries: vi.fn().mockResolvedValue([]),
    markDeliveryReversed: vi.fn(),
    ...overrides,
  };
}
const saleDetail = { id: 11, lineNumber: 1, productId: 7, quantity: d(5), quantityDelivered: d(0), costTotal: d(0), conversionFactor: d(1), product: { internalCode: 'P-7' } };

describe('entrega y reversión', () => {
  it('registra SALE_ISSUE al costo promedio y marca la venta entregada', async () => {
    const repository = inventoryRepository();
    const result = await createSaleInventory(repository).deliver(1, { id: 9, code: 'V-000001', costTotal: d(0), details: [saleDetail] },
      { warehouseId: 3, deliveryType: 'PICKUP', code: 'ENT-000001' }, [{ detail: saleDetail, quantity: d(5) }], { actorUserId: 1 }, {});
    expect(repository.createMovement).toHaveBeenCalledTimes(2);
    expect(repository.createMovement.mock.calls[0][0]).toMatchObject({ movementType: 'SALE_ISSUE', referenceType: 'SALE', referenceId: 9, inventoryLocationId: 101 });
    expect(result.costTotal.toString()).toBe('50');
    expect(result.complete).toBe(true);
    expect(repository.updateSale.mock.calls[0][2]).toMatchObject({ status: 'DELIVERED' });
    expect(repository.updateCostAverage.mock.calls.at(-1)[2].quantityOnHand.toString()).toBe('11');
  });
  it('entrega parcial', async () => {
    const repository = inventoryRepository();
    await createSaleInventory(repository).deliver(1, { id: 9, code: 'V', costTotal: d(0), details: [saleDetail] },
      { warehouseId: 3, deliveryType: 'PICKUP', code: 'ENT' }, [{ detail: saleDetail, quantity: d(2) }], { actorUserId: 1 }, {});
    expect(repository.updateSale.mock.calls[0][2].status).toBe('PARTIALLY_DELIVERED');
  });
  it('reversa con REVERSAL al mismo costo (RN-VEN-011)', async () => {
    const repository = inventoryRepository({
      activeDeliveries: vi.fn().mockResolvedValue([{ id: 4, warehouseId: 3, details: [{ inventoryLotId: 1, inventoryLocationId: 101, quantity: d(5), unitCost: d(10), totalCost: d(50), inventoryMovementId: 77n, inventoryLot: { productId: 7 } }] }]),
    });
    expect(await createSaleInventory(repository).reverseDeliveries(1, { id: 9 }, 'error', { actorUserId: 1 }, {})).toBe(1);
    expect(repository.incrementBalance).toHaveBeenCalledWith(1, 1, 101, d(5), {});
    expect(repository.createMovement.mock.calls[0][0]).toMatchObject({ movementType: 'REVERSAL', reversalOfMovementId: 77n, quantityIn: d(5) });
    expect(repository.markDeliveryReversed).toHaveBeenCalledWith(1, 4, {});
  });
});

function setup({ sale = {}, repo = {} } = {}) {
  const stored = {
    id: 9, code: 'V-000001', status: 'DRAFT', updatedAt, documentType: 'CCF', pointOfSaleId: 2, branchId: 1, customerId: 5,
    customer: taxpayer, paymentCondition: 'CASH', creditDays: 0, deliveryMode: 'SCHEDULED', total: d(224), costTotal: d(0),
    pointOfSale: { defaultWarehouseId: 3 },
    details: [{ ...saleDetail, quantity: d(10), lineSubtotal: d(200) }],
    ...sale,
  };
  const repository = {
    ...inventoryRepository(),
    lock: vi.fn().mockResolvedValue(stored), find: vi.fn().mockResolvedValue(stored),
    findCustomer: vi.fn().mockResolvedValue(taxpayer),
    findPointOfSale: vi.fn().mockResolvedValue({ id: 2, branchId: 1, isActive: true, branch: { status: 'ACTIVE' }, mhEstablishmentCode: 'M001', mhPointOfSaleCode: 'P001', defaultWarehouseId: 3 }),
    findDefaultPriceList: vi.fn().mockResolvedValue({ id: 3 }), findPriceList: vi.fn().mockResolvedValue({ id: 3, isActive: true }),
    findProducts: vi.fn().mockResolvedValue([{ id: 7, internalCode: 'P-7', name: 'Producto', isActive: true, saleUnitId: 2 }]),
    findWarehouse: vi.fn().mockResolvedValue({ id: 3, branchId: 1, isActive: true }),
    averageCosts: vi.fn().mockResolvedValue(new Map([[7, d(10)]])),
    create: vi.fn().mockImplementation((data, details) => ({ id: 9, ...data, details })),
    createPayments: vi.fn(),
    markQuotationConverted: vi.fn().mockResolvedValue({ count: 1 }),
    ...repo,
  };
  const quotationsRepository = { expireOverdue: vi.fn(), find: vi.fn() };
  const service = createSalesService({
    repository, quotationsRepository, entityChangeService: { record: vi.fn() },
    catalogRepository: { applicablePrices: vi.fn().mockResolvedValue(new Map([[7, { unitPrice: '20', minUnitPrice: '18' }]])) },
    runInTransaction: (fn) => fn({ tx: true }), generateCode: vi.fn().mockResolvedValue('V-000001'),
    loadSettings: vi.fn().mockResolvedValue(settings), today: () => new Date('2026-12-10T00:00:00Z'),
    reserveNumber: vi.fn().mockResolvedValue(42n), newUuid: () => 'abcd-ef',
  });
  return { service, repository, quotationsRepository };
}
const context = { actorUserId: 1 };

describe('servicio de ventas', () => {
  it('crea un borrador CCF con totales y origen del precio', async () => {
    const { service, repository } = setup();
    const created = await service.create(1, { pointOfSaleId: 2, customerId: 5, details: [{ productId: 7, quantity: 10, discountPercent: 0 }] }, context, { canOverride: false });
    expect(created).toMatchObject({ branchId: 1, documentType: 'CCF', deliveryMode: 'IMMEDIATE' });
    expect(created.total.toString()).toBe('224');
    expect(repository.create.mock.calls[0][1][0]).toMatchObject({ priceSource: 'LIST', description: 'Producto', saleUnitId: 2 });
  });
  it('confirma: correlativo, número de control, pagos exactos y snapshot', async () => {
    const { service, repository } = setup();
    await service.confirm(1, 9, { expectedUpdatedAt, payments: [{ paymentMethod: 'CASH', amount: 224 }] }, context);
    const data = repository.updateSale.mock.calls[0][2];
    expect(data).toMatchObject({ status: 'CONFIRMED', documentNumber: 42n, dteControlNumber: 'DTE-03-M001P001-000000000000042', dteGenerationCode: 'ABCD-EF' });
    expect(data.amountInWords).toBe('DOSCIENTOS VEINTICUATRO 00/100 DÓLARES');
    expect(data.customerSnapshot.nrc).toBe('123456');
    expect(repository.createPayments.mock.calls[0][0][0]).toMatchObject({ mhPaymentCode: '01' });
    expect(repository.createMovement).not.toHaveBeenCalled();
  });
  it('exige pagos iguales al total en contado', async () => {
    const { service } = setup();
    await expect(service.confirm(1, 9, { expectedUpdatedAt, payments: [{ paymentMethod: 'CASH', amount: 200 }] }, context)).rejects.toMatchObject({ details: { reason: 'PAYMENTS_MISMATCH' } });
  });
  it('bloquea precios bajo costo (RN-VEN-013)', async () => {
    const { service } = setup({ repo: { averageCosts: vi.fn().mockResolvedValue(new Map([[7, d(25)]])) } });
    await expect(service.confirm(1, 9, { expectedUpdatedAt, payments: [{ paymentMethod: 'CASH', amount: 224 }] }, context)).rejects.toMatchObject({ details: { reason: 'BELOW_COST' } });
  });
  it('FCF sobre el umbral al consumidor final exige receptor (RN-VEN-004)', async () => {
    const finalConsumer = { ...taxpayer, isFinalConsumer: true, nrc: null, documentNumber: null };
    const { service } = setup({ sale: { documentType: 'FCF', customer: finalConsumer, total: d(30000) } });
    await expect(service.confirm(1, 9, { expectedUpdatedAt, payments: [{ paymentMethod: 'CASH', amount: 30000 }] }, context)).rejects.toMatchObject({ details: { reason: 'RECEIVER_ID_REQUIRED' } });
  });
  it('entrega inmediata en la misma transacción', async () => {
    const { service, repository } = setup({ sale: { deliveryMode: 'IMMEDIATE' } });
    await service.confirm(1, 9, { expectedUpdatedAt, payments: [{ paymentMethod: 'CASH', amount: 224 }] }, context);
    expect(repository.createDelivery).toHaveBeenCalled();
    expect(repository.updateSale.mock.calls.at(-1)[2].status).toBe('DELIVERED');
  });
  it('detecta cambios concurrentes', async () => {
    const { service } = setup();
    await expect(service.confirm(1, 9, { expectedUpdatedAt: new Date().toISOString(), payments: [] }, context)).rejects.toMatchObject({ statusCode: 409 });
  });
  it('cancela solo sin entregas y anula con reversión', async () => {
    const delivered = setup({ sale: { status: 'DELIVERED', documentNumber: 42n } });
    await expect(delivered.service.cancel(1, 9, { expectedUpdatedAt, reason: 'error' }, context)).rejects.toMatchObject({ statusCode: 409 });
    await delivered.service.void(1, 9, { expectedUpdatedAt, reason: 'error de captura' }, context);
    expect(delivered.repository.activeDeliveries).toHaveBeenCalled();
    expect(delivered.repository.updateSale.mock.calls[0][2]).toMatchObject({ status: 'VOIDED', dteStatus: 'INVALIDATED' });
    const confirmed = setup({ sale: { status: 'CONFIRMED', documentNumber: 42n } });
    await confirmed.service.cancel(1, 9, { expectedUpdatedAt, reason: 'cliente desistió' }, context);
    expect(confirmed.repository.updateSale.mock.calls[0][2]).toMatchObject({ status: 'CANCELLED', dteStatus: 'INVALIDATED' });
  });
  it('despacho exige vehículo y conductor válidos', async () => {
    const { service } = setup({ sale: { status: 'CONFIRMED' } });
    await expect(service.deliver(1, 9, { expectedUpdatedAt, deliveryType: 'DISPATCH' }, context)).rejects.toThrow(/vehicle and a driver/);
  });
  it('rechaza almacenes de otra sucursal (RN-VEN-001)', async () => {
    const { service } = setup({ sale: { status: 'CONFIRMED' }, repo: { findWarehouse: vi.fn().mockResolvedValue({ id: 4, branchId: 2, isActive: true }) } });
    await expect(service.deliver(1, 9, { expectedUpdatedAt, warehouseId: 4, deliveryType: 'PICKUP' }, context)).rejects.toThrow(/RN-VEN-001/);
  });
  it('convierte una cotización una sola vez conservando sus precios (RN-VEN-014)', async () => {
    const { service, repository, quotationsRepository } = setup();
    quotationsRepository.find.mockResolvedValue({
      id: 4, code: 'CV-000001', status: 'ACCEPTED', branchId: 1, customerId: 5, priceListId: 3, intendedDocumentType: 'CCF',
      paymentCondition: 'CASH', creditDays: 0,
      details: [{ productId: 7, quantity: d(2), discountPercent: d(0), unitPrice: d(25), listUnitPrice: d(20), minUnitPrice: d(18), priceOverridden: true, taxClassification: 'TAXED' }],
    });
    const sale = await service.convertQuotation(1, 4, { pointOfSaleId: 2 }, context, { canOverride: false });
    expect(sale.salesQuotationId).toBe(4);
    expect(repository.create.mock.calls[0][1][0]).toMatchObject({ priceSource: 'MANUAL' });
    expect(repository.create.mock.calls[0][1][0].unitPrice.toString()).toBe('25');
    repository.markQuotationConverted.mockResolvedValue({ count: 0 });
    await expect(service.convertQuotation(1, 4, { pointOfSaleId: 2 }, context, { canOverride: false })).rejects.toThrow(/already converted/);
  });
});

describe('presentación', () => {
  it('oculta costos y serializa BigInt', () => {
    const view = serialize(hideCosts({ id: 1, documentNumber: 42n, costTotal: d(5), details: [{ id: 1, unitCost: d(1), costTotal: d(5) }], deliveries: [{ costTotal: 1, details: [{ totalCost: 1, inventoryMovementId: 7n }] }] }));
    expect(view).toEqual({ id: 1, documentNumber: '42', details: [{ id: 1 }], deliveries: [{ details: [{ inventoryMovementId: '7' }] }] });
  });
  it('códigos MH de pago y snapshot del cliente', () => {
    expect(mhPaymentCodes.TRANSFER).toBe('05');
    expect(customerSnapshot(taxpayer)).toMatchObject({ legalName: 'Cliente S.A.', nrc: '123456', address: 'Calle 1, El Salvador' });
  });
  it('FCF muestra precios con IVA y número de control', () => {
    const doc = buildSaleDocument({
      company: { legalName: 'Empresa', nit: '1', nrc: '2' },
      sale: {
        code: 'V-000001', documentType: 'FCF', status: 'DELIVERED', vatRate: '0.13', dteControlNumber: 'DTE-01-M001P001-000000000000001', dteGenerationCode: 'X',
        saleDate: '2026-12-10T15:00:00.000Z', paymentCondition: 'CASH', creditDays: 0, branch: { name: 'Central' }, customer: { code: 'CLI-1', legalName: 'Consumidor final' },
        subtotal: 100, discountTotal: 0, taxableTotal: 100, exemptTotal: 0, nonSubjectTotal: 0, vatTotal: 13, vatWithheld: 0, vatPerceived: 0, total: 113,
        details: [{ lineNumber: 1, product: { internalCode: 'P' }, description: 'Producto', quantity: 1, unitPrice: 100, discountPercent: 0, lineSubtotal: 100, taxClassification: 'TAXED' }],
      },
    });
    const text = JSON.stringify(doc.content);
    expect(text).toContain('DTE-01-M001P001-000000000000001');
    expect(text).toContain('$113.00');
    expect(text).not.toContain('IVA 13%');
  });
});
