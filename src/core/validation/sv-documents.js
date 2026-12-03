/**
 * Validaciones de documentos de identidad de El Salvador.
 * Reutilizable por empleados (Etapa 1) y clientes (Etapa 4).
 */

export const duiPattern = /^\d{8}-\d$/;

/**
 * DUI `########-#`: el dígito verificador es (10 - Σ dígito_i · (9 - i)) mód 10,
 * con i = 0..7 sobre los ocho primeros dígitos.
 */
export function isValidDui(value) {
  if (typeof value !== 'string' || !duiPattern.test(value)) return false;
  const digits = value.replace('-', '').split('').map(Number);
  const sum = digits.slice(0, 8).reduce((total, digit, index) => total + digit * (9 - index), 0);
  return (10 - (sum % 10)) % 10 === digits[8];
}

/** Normaliza un DUI escrito con o sin guion (`123456789` → `12345678-9`). */
export function normalizeDui(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length === 9 ? `${digits.slice(0, 8)}-${digits.slice(8)}` : String(value ?? '').trim();
}

/**
 * Placa de vehículo: se guarda en mayúsculas, con espacios simples y sin espacios
 * alrededor del guion (`p 123 - 456` → `P 123-456`). Acepta los prefijos usados en el
 * país (P, A, C, M, N, O, AB, MI, RE, T, …) sin imponer una lista cerrada.
 */
export function normalizePlate(value) {
  return String(value ?? '')
    .toUpperCase()
    .trim()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
}

export const platePattern = /^[A-Z]{1,3}[ -]?[0-9A-F]{1,4}(-?[0-9A-F]{3})?$/;

export const nitPattern = /^\d{4}-\d{6}-\d{3}-\d$/;

/** Normaliza un NIT de 14 dígitos (`06141234567890` → `0614-123456-789-0`) o un DUI homologado. */
export function normalizeNit(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 14) return `${digits.slice(0, 4)}-${digits.slice(4, 10)}-${digits.slice(10, 13)}-${digits.slice(13)}`;
  if (digits.length === 9) return normalizeDui(digits);
  return String(value ?? '').trim();
}

/**
 * RN-CLI-002: NIT `####-######-###-#` (14 dígitos). El DUI homologado es válido como
 * NIT de persona natural (`allowDui`). Solo se valida el formato: el MH no publica
 * un algoritmo único de dígito verificador vigente para todos los NIT.
 */
export function isValidNit(value, { allowDui = false } = {}) {
  if (typeof value !== 'string') return false;
  if (nitPattern.test(value)) return true;
  return allowDui && isValidDui(value);
}

export const nrcPattern = /^\d{1,7}-\d$/;

/** NRC `######-#` de longitud variable (`2345678` → `234567-8`). */
export function normalizeNrc(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 2 ? `${digits.slice(0, -1)}-${digits.slice(-1)}` : String(value ?? '').trim();
}

export function isValidNrc(value) {
  return typeof value === 'string' && nrcPattern.test(value);
}
