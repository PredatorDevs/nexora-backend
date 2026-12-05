import { describe, expect, it, vi } from 'vitest';
import { calculateSalesDocument, baseFromGross } from '../../../../src/modules/sales-shared/sales-calculator.js';
import { amountInWords, integerInWords } from '../../../../src/modules/sales-shared/amount-in-words.js';
import {
  assertDocumentTypeAllowed, resolveLinePrice, suggestDocumentType, todayInElSalvador,
} from '../../../../src/modules/sales-shared/sales-rules.js';
import { createSalesQuotationsService } from '../../../../src/modules/sales-quotations/sales-quotations.service.js';
import { buildSalesQuotationDocument } from '../../../../src/modules/sales-quotations/sales-quotation-pdf.js';

const settings = {
  vatRate: '0.13', isLargeTaxpayer: false, withholdingRate: '0.01', perceptionRate: '0.01',
  withholdingThreshold: '100', quotationValidityDays: 15,
};
const sv = { abbreviation: 'SV' };
const taxpayer = { id: 5, isActive: true, nrc: '123456', taxpayerType: 'MEDIUM', economicActivityId: 1, addressLine: 'Calle 1', country: sv, isWithholdingAgent: true, isVatExempt: false, priceListId: null, defaultPaymentCondition: 'CASH', creditDays: 0 };

describe('cálculo de documentos de venta', () => {
  it('CCF con retención: 10 × 20 → gravado 200, IVA 26, retenido 2, total 224', () => {
    const { totals, lines } = calculateSalesDocument({
      lines: [{ quantity: 10, unitPrice: 20, discountPercent: 0, taxClassification: 'TAXED' }],
      documentType: 'CCF', vatRate: '0.13', settings, customer: taxpayer,
    });
    expect(totals.taxableTotal.toString()).toBe('200');
    expect(totals.vatTotal.toString()).toBe('26');
    expect(totals.vatWithheld.toString()).toBe('2');
    expect(totals.total.toString()).toBe('224');
    expect(lines[0].lineTotal.toString()).toBe('226');
  });
  it('percepción cuando la empresa es gran contribuyente; FEX sin IVA', () => {
    const big = { ...settings, isLargeTaxpayer: true };
    const ccf = calculateSalesDocument({ lines: [{ quantity: 1, unitPrice: 100, taxClassification: 'TAXED' }], documentType: 'CCF', vatRate: '0.13', settings: big, customer: taxpayer });
    expect(ccf.totals.vatWithheld.toString()).toBe('0');
    expect(ccf.totals.vatPerceived.toString()).toBe('1');
    const fex = calculateSalesDocument({ lines: [{ quantity: 2, unitPrice: 50, taxClassification: 'TAXED' }], documentType: 'FEX', vatRate: '0.13', settings, customer: {} });
    expect(fex.totals.vatTotal.toString()).toBe('0');
    expect(fex.totals.total.toString()).toBe('100');
  });
  it('descuento, exentos y base desde precio con IVA', () => {
    const { totals } = calculateSalesDocument({
      lines: [{ quantity: 1, unitPrice: 100, discountPercent: 10, taxClassification: 'TAXED' }, { quantity: 1, unitPrice: 50, taxClassification: 'EXEMPT' }],
      documentType: 'FCF', vatRate: '0.13', settings, customer: {},
    });
    expect(totals.discountTotal.toString()).toBe('10');
    expect(totals.exemptTotal.toString()).toBe('50');
    expect(totals.total.toString()).toBe('151.7');
    expect(baseFromGross(113, '0.13').toString()).toBe('100');
  });
});

describe('monto en letras', () => {
  it('convierte enteros y montos', () => {
    expect(integerInWords(0)).toBe('CERO');
    expect(amountInWords('123.45')).toBe('CIENTO VEINTITRÉS 45/100 DÓLARES');
    expect(amountInWords(1)).toMatch(/^UN 00\/100 D/);
  });
});

describe('reglas de venta', () => {
  it('sugiere y valida el tipo de documento', () => {
    expect(suggestDocumentType(taxpayer)).toBe('CCF');
    expect(suggestDocumentType({ country: sv })).toBe('FCF');
    expect(suggestDocumentType({ country: { abbreviation: 'GT' } })).toBe('FEX');
    expect(() => assertDocumentTypeAllowed('CCF', { country: sv })).toThrow();
    expect(() => assertDocumentTypeAllowed('FEX', taxpayer)).toThrow();
    expect(() => assertDocumentTypeAllowed('CCF', taxpayer)).not.toThrow();
  });
  it('precio de lista, sobreprecio y mínimo (RN-VEN-012)', () => {
    const applicable = { unitPrice: '10', minUnitPrice: '9' };
    expect(resolveLinePrice({ applicable, canOverride: false, productLabel: 'P' }).priceOverridden).toBe(false);
    expect(() => resolveLinePrice({ applicable, requestedUnitPrice: 12, canOverride: false, productLabel: 'P' })).toThrow(/override/);
    expect(() => resolveLinePrice({ applicable, discountPercent: 20, canOverride: false, productLabel: 'P' })).toThrow(/override/);
    expect(resolveLinePrice({ applicable, requestedUnitPrice: 8, canOverride: true, productLabel: 'P' }).priceOverridden).toBe(true);
    expect(() => resolveLinePrice({ applicable: null, canOverride: true, productLabel: 'P' })).toThrow(/no approved price/);
  });
  it('fecha local de El Salvador', () => {
    expect(todayInElSalvador(new Date('2026-12-04T03:00:00Z')).toISOString()).toBe('2026-12-03T00:00:00.000Z');
  });
});

function setup(overrides = {}) {
  const updatedAt = new Date('2026-12-01T00:00:00.000Z');
  const stored = { id: 9, code: 'CV-000001', status: 'DRAFT', updatedAt, details: [], customer: taxpayer, intendedDocumentType: 'CCF', validUntil: new Date('2026-12-20T00:00:00Z') };
  const repository = {
    expireOverdue: vi.fn(), find: vi.fn().mockResolvedValue(stored),
    findCustomer: vi.fn().mockResolvedValue(taxpayer), findBranch: vi.fn().mockResolvedValue({ id: 1, status: 'ACTIVE' }),
    findDefaultPriceList: vi.fn().mockResolvedValue({ id: 3 }), findPriceList: vi.fn().mockResolvedValue({ id: 3, isActive: true }),
    findSeller: vi.fn(), findProducts: vi.fn().mockResolvedValue([{ id: 7, internalCode: 'P-7', isActive: true, saleUnitId: 2 }]),
    create: vi.fn().mockImplementation((data, details) => ({ id: 9, ...data, details })),
    transition: vi.fn().mockResolvedValue({ count: 1 }),
    ...overrides,
  };
  const catalogRepository = { applicablePrices: vi.fn().mockResolvedValue(new Map([[7, { unitPrice: '20', minUnitPrice: '18' }]])) };
  const entityChangeService = { record: vi.fn() };
  const service = createSalesQuotationsService({
    repository, catalogRepository, entityChangeService, runInTransaction: (fn) => fn({ tx: true }),
    generateCode: vi.fn().mockResolvedValue('CV-000001'), today: () => new Date('2026-12-03T00:00:00Z'),
    loadSettings: vi.fn().mockResolvedValue(settings),
  });
  return { service, repository, entityChangeService, updatedAt };
}

describe('servicio de cotizaciones', () => {
  const context = { actorUserId: 1 };
  it('crea con lista predeterminada, CCF sugerido, vigencia y totales', async () => {
    const { service, repository, entityChangeService } = setup();
    const created = await service.create(1, { branchId: 1, customerId: 5, details: [{ productId: 7, quantity: 10, discountPercent: 0 }] }, context, { canOverride: false });
    expect(created.code).toBe('CV-000001');
    expect(created.intendedDocumentType).toBe('CCF');
    expect(created.priceListId).toBe(3);
    expect(created.validUntil.toISOString()).toBe('2026-12-18T00:00:00.000Z');
    expect(created.total.toString()).toBe('224');
    expect(repository.create.mock.calls[0][1][0]).toMatchObject({ saleUnitId: 2, taxClassification: 'TAXED', lineNumber: 1 });
    expect(repository.create.mock.calls[0][1][0]).not.toHaveProperty('gross');
    expect(entityChangeService.record).toHaveBeenCalled();
  });
  it('rechaza clientes inactivos y precio manual sin permiso', async () => {
    const inactive = setup({ findCustomer: vi.fn().mockResolvedValue({ ...taxpayer, isActive: false }) });
    await expect(inactive.service.create(1, { branchId: 1, customerId: 5, details: [{ productId: 7, quantity: 1 }] }, context, { canOverride: false })).rejects.toThrow(/RN-CLI-004/);
    const { service } = setup();
    await expect(service.create(1, { branchId: 1, customerId: 5, details: [{ productId: 7, quantity: 1, unitPrice: 25 }] }, context, { canOverride: false })).rejects.toMatchObject({ statusCode: 403 });
  });
  it('emite borradores y bloquea transiciones inválidas', async () => {
    const { service, repository, updatedAt } = setup();
    await service.issue(1, 9, { expectedUpdatedAt: updatedAt.toISOString() }, context);
    expect(repository.transition.mock.calls[0][4]).toMatchObject({ status: 'ISSUED', issuedByUserId: 1 });
    await expect(service.accept(1, 9, { expectedUpdatedAt: updatedAt.toISOString() }, context)).rejects.toMatchObject({ statusCode: 409 });
  });
  it('detecta conflictos de concurrencia', async () => {
    const { service, updatedAt } = setup({ transition: vi.fn().mockResolvedValue({ count: 0 }) });
    await expect(service.cancel(1, 9, { expectedUpdatedAt: updatedAt.toISOString(), reason: 'Cliente desistió' }, context)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('PDF de cotización', () => {
  it('arma el documento con monto en letras', () => {
    const doc = buildSalesQuotationDocument({
      company: { legalName: 'Empresa S.A. de C.V.', nit: '0614', nrc: '1' },
      quotation: {
        code: 'CV-000001', quotationDate: new Date('2026-12-03'), validUntil: new Date('2026-12-18'), intendedDocumentType: 'CCF',
        paymentCondition: 'CASH', creditDays: 0, branch: { name: 'Central' }, customer: { code: 'CLI-1', legalName: 'Cliente', country: { name: 'El Salvador' } },
        subtotal: 200, discountTotal: 0, taxableTotal: 200, exemptTotal: 0, nonSubjectTotal: 0, vatRate: '0.13', vatTotal: 26, vatWithheld: 2, vatPerceived: 0, total: 224,
        details: [{ lineNumber: 1, product: { internalCode: 'P-7', name: 'Producto' }, quantity: 10, unitPrice: 20, discountPercent: 0, lineSubtotal: 200, taxClassification: 'TAXED' }],
      },
    });
    expect(JSON.stringify(doc.content)).toContain('DOSCIENTOS VEINTICUATRO 00/100');
    expect(JSON.stringify(doc.content)).toContain('IVA retenido');
  });
});
