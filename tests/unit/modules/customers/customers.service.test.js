import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCustomersService, normalizeCustomerFiscalData } from '../../../../src/modules/customers/customers.service.js';
import { isValidNit, isValidNrc, normalizeNit, normalizeNrc } from '../../../../src/core/validation/sv-documents.js';
import { provisionFinalConsumer } from '../../../../src/modules/customers/final-consumer.js';

const base = {
  personType: 'NATURAL', legalName: 'Ana Pérez', documentType: null, documentNumber: null, nrc: null,
  taxpayerType: 'NONE', economicActivityId: null, isWithholdingAgent: false, isVatExempt: false,
  exemptionReference: null, countryId: 1, departmentId: 2, municipalityId: 3, districtId: 4,
  addressLine: 'Centro', defaultPaymentCondition: 'CASH', creditDays: 0, creditLimit: 0,
};
const taxpayer = {
  ...base, personType: 'JURIDICA', legalName: 'Comercial S.A. de C.V.', documentType: 'NIT',
  documentNumber: '06141234567890', nrc: '2345678', taxpayerType: 'MEDIUM', economicActivityId: 5,
};
const updatedAt = new Date('2026-12-01T00:00:00.000Z');

describe('documentos SV', () => {
  it('normaliza y valida NIT, DUI homologado y NRC', () => {
    expect(normalizeNit('06141234567890')).toBe('0614-123456-789-0');
    expect(isValidNit('0614-123456-789-0')).toBe(true);
    expect(isValidNit('00000001-7')).toBe(false);
    expect(isValidNit('00000001-7', { allowDui: true })).toBe(false);
    expect(isValidNit('04776587-9', { allowDui: true })).toBe(true);
    expect(normalizeNrc('2345678')).toBe('234567-8');
    expect(isValidNrc('234567-8')).toBe(true);
    expect(isValidNrc('ABC')).toBe(false);
  });
});

describe('RN-CLI-001/002', () => {
  it('acepta un contribuyente completo y normaliza documentos', () => {
    const value = normalizeCustomerFiscalData(taxpayer);
    expect(value.documentNumber).toBe('0614-123456-789-0');
    expect(value.nrc).toBe('234567-8');
  });
  it('exige tipo de contribuyente, actividad y dirección con NRC', () => {
    expect(() => normalizeCustomerFiscalData({ ...taxpayer, taxpayerType: 'NONE' })).toThrow(/taxpayer type/);
    expect(() => normalizeCustomerFiscalData({ ...taxpayer, economicActivityId: null })).toThrow(/economic activity/);
    expect(() => normalizeCustomerFiscalData({ ...taxpayer, addressLine: null })).toThrow(/address/);
    expect(() => normalizeCustomerFiscalData({ ...base, taxpayerType: 'SMALL' })).toThrow(/NRC/);
  });
  it('valida DUI y tipo de persona', () => {
    expect(() => normalizeCustomerFiscalData({ ...base, documentType: 'DUI', documentNumber: '00000001-0' })).toThrow(/DUI/);
    expect(() => normalizeCustomerFiscalData({ ...base, personType: 'JURIDICA', documentType: 'DUI', documentNumber: '04776587-9' })).toThrow(/natural/);
    expect(normalizeCustomerFiscalData({ ...base, documentType: 'DUI', documentNumber: '047765879' }).documentNumber).toBe('04776587-9');
  });
  it('exige tipo y número de documento juntos, referencia de exención y días de crédito', () => {
    expect(() => normalizeCustomerFiscalData({ ...base, documentType: 'NIT' })).toThrow(/together/);
    expect(() => normalizeCustomerFiscalData({ ...base, isVatExempt: true })).toThrow(/exemption/);
    expect(() => normalizeCustomerFiscalData({ ...base, defaultPaymentCondition: 'CREDIT', creditDays: 0 })).toThrow(/credit days/);
    expect(normalizeCustomerFiscalData({ ...base, creditDays: 30 }).creditDays).toBe(0);
  });
});

describe('customers service', () => {
  let repository;
  let service;
  let changes;
  const finalConsumer = { id: 1, companyId: 7, isFinalConsumer: true, isActive: true, updatedAt, ...base, legalName: 'Consumidor final' };
  beforeEach(() => {
    repository = {
      findReferences: vi.fn().mockResolvedValue({
        company: { id: 7, status: 'ACTIVE', countryId: 1 }, country: { id: 1, abbreviation: 'SV' },
        district: { id: 4 }, economicActivity: { id: 5 },
      }),
      createCustomer: vi.fn().mockImplementation((companyId, data) => ({ id: 9, companyId, isActive: true, updatedAt, ...data })),
      findCustomer: vi.fn(),
      updateCustomer: vi.fn().mockImplementation((companyId, id, expected, data) => ({ id, companyId, ...data })),
      findPrimaryContact: vi.fn().mockResolvedValue(null),
      createContact: vi.fn().mockResolvedValue({ id: 12, isPrimary: true, isActive: true }),
    };
    changes = { record: vi.fn() };
    service = createCustomersService({
      repository, entityChangeService: changes,
      runInTransaction: (operation) => operation({ tx: true }),
      generateCode: vi.fn().mockResolvedValue('CLI-000002'),
    });
  });

  it('crea un contribuyente con código y bitácora', async () => {
    const created = await service.create(7, taxpayer, { actorUserId: 1 });
    expect(created.code).toBe('CLI-000002');
    expect(repository.createCustomer).toHaveBeenCalledWith(7, expect.objectContaining({ nrc: '234567-8' }), { tx: true });
    expect(changes.record).toHaveBeenCalled();
  });
  it('exige dirección SV completa para clientes en El Salvador', async () => {
    repository.findReferences.mockResolvedValue({ company: { id: 7, status: 'ACTIVE' }, country: { id: 1, abbreviation: 'SV' }, district: null, economicActivity: null });
    await expect(service.create(7, base, {})).rejects.toMatchObject({ statusCode: 400 });
  });
  it('rechaza NRC en clientes extranjeros', async () => {
    repository.findReferences.mockResolvedValue({ company: { id: 7, status: 'ACTIVE' }, country: { id: 2, abbreviation: 'GT' }, district: null, economicActivity: { id: 5 } });
    await expect(service.create(7, { ...taxpayer, countryId: 2, departmentId: null, municipalityId: null, districtId: null }, {})).rejects.toThrow(/NRC/);
  });
  it('protege al consumidor final (RN-CLI-003)', async () => {
    repository.findCustomer.mockResolvedValue(finalConsumer);
    await expect(service.update(7, 1, { legalName: 'Otro', expectedUpdatedAt: updatedAt.toISOString() }, {})).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.changeStatus(7, 1, { isActive: false, expectedUpdatedAt: updatedAt.toISOString() }, {})).rejects.toMatchObject({ statusCode: 409 });
    await expect(service.createContact(7, 1, { fullName: 'X' }, {})).rejects.toMatchObject({ statusCode: 409 });
    await service.update(7, 1, { phone: '2222-0000', expectedUpdatedAt: updatedAt.toISOString() }, {});
    expect(repository.updateCustomer).toHaveBeenCalledWith(7, 1, updatedAt, { phone: '2222-0000' }, { tx: true });
  });
  it('valida el cliente resultante al actualizar', async () => {
    repository.findCustomer.mockResolvedValue({ id: 9, companyId: 7, isFinalConsumer: false, isActive: true, updatedAt, ...taxpayer, documentNumber: '0614-123456-789-0', nrc: '234567-8' });
    await expect(service.update(7, 9, { taxpayerType: 'NONE', expectedUpdatedAt: updatedAt.toISOString() }, {})).rejects.toThrow(/taxpayer type/);
    await service.update(7, 9, { nrc: null, taxpayerType: 'NONE', expectedUpdatedAt: updatedAt.toISOString() }, {});
    expect(repository.updateCustomer).toHaveBeenLastCalledWith(7, 9, updatedAt, { nrc: null, taxpayerType: 'NONE' }, { tx: true });
  });
  it('devuelve 409 de concurrencia si cambió el cliente', async () => {
    repository.findCustomer.mockResolvedValue({ id: 9, companyId: 7, isFinalConsumer: false, isActive: true, updatedAt, ...base });
    repository.updateCustomer.mockResolvedValue(null);
    await expect(service.update(7, 9, { phone: '1', expectedUpdatedAt: updatedAt.toISOString() }, {})).rejects.toMatchObject({ statusCode: 409 });
  });
  it('no agrega contactos a clientes inactivos', async () => {
    repository.findCustomer.mockResolvedValue({ id: 9, isFinalConsumer: false, isActive: false });
    await expect(service.createContact(7, 9, { fullName: 'X' }, {})).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('provisionFinalConsumer', () => {
  it('crea el consumidor final una sola vez', async () => {
    const client = {
      customer: { findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1 }), create: vi.fn().mockResolvedValue({ id: 1 }) },
      company: { findUnique: vi.fn().mockResolvedValue({ countryId: 1 }) },
    };
    const code = vi.fn().mockResolvedValue('CLI-000001');
    await provisionFinalConsumer(client, 7, code);
    await provisionFinalConsumer(client, 7, code);
    expect(client.customer.create).toHaveBeenCalledTimes(1);
    expect(client.customer.create.mock.calls[0][0].data).toMatchObject({ isFinalConsumer: true, legalName: 'Consumidor final', countryId: 1, code: 'CLI-000001' });
  });
});
