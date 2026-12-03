import { describe, expect, it } from 'vitest';
import { isValidDui, normalizeDui, normalizePlate, platePattern } from '../../../../src/core/validation/sv-documents.js';

describe('documentos de El Salvador', () => {
  it('valida el dígito verificador del DUI', () => {
    expect(isValidDui('00016297-5')).toBe(true);
    expect(isValidDui('00016297-4')).toBe(false);
    expect(isValidDui('0001629-75')).toBe(false);
    expect(isValidDui(null)).toBe(false);
  });

  it('normaliza el DUI escrito sin guion', () => {
    expect(normalizeDui('000162975')).toBe('00016297-5');
    expect(normalizeDui(' 00016297-5 ')).toBe('00016297-5');
  });

  it('normaliza y valida placas', () => {
    expect(normalizePlate(' p123 - 456 ')).toBe('P123-456');
    expect(normalizePlate('c  12-345')).toBe('C 12-345');
    for (const plate of ['P123-456', 'C 12-345', 'AB 1A2-3F4', 'M 123456'])
      expect(platePattern.test(plate), plate).toBe(true);
    for (const plate of ['123-456', 'P', 'PXYZ-123'])
      expect(platePattern.test(plate), plate).toBe(false);
  });
});
