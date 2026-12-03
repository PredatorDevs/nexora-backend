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
