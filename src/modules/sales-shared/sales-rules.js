import { Prisma } from '@prisma/client';
import { AppError } from '../../core/errors/app-error.js';
import { errorCodes } from '../../core/errors/error-codes.js';

const d = (value) => new Prisma.Decimal(value ?? 0);
const invalid = (message, fields, details = {}) => new AppError({ code: errorCodes.validation, message, details: { ...(fields ? { fields } : {}), ...details }, statusCode: 400 });
const forbidden = (message, details) => new AppError({ code: errorCodes.forbidden, message, details, statusCode: 403 });

export const isForeignCustomer = (customer) => customer.country?.abbreviation && customer.country.abbreviation !== 'SV';

/** Tipo de documento sugerido según el cliente. */
export function suggestDocumentType(customer) {
  if (isForeignCustomer(customer)) return 'FEX';
  return customer.nrc ? 'CCF' : 'FCF';
}

/** RN-VEN-002: CCF solo a contribuyentes completos (RN-CLI-001); FEX solo a clientes del exterior. */
export function assertDocumentTypeAllowed(documentType, customer) {
  if (!['FCF', 'CCF', 'FEX'].includes(documentType))
    throw invalid('Sales documents must be FCF, CCF, or FEX.', ['documentType']);
  if (documentType === 'CCF' && (!customer.nrc || customer.taxpayerType === 'NONE' || !customer.economicActivityId || !customer.addressLine))
    throw invalid('A CCF requires a customer with NRC, taxpayer type, economic activity, and address.', ['documentType']);
  if (documentType === 'FEX' && !isForeignCustomer(customer))
    throw invalid('An export invoice (FEX) requires a customer outside El Salvador.', ['documentType']);
  if (documentType !== 'FEX' && isForeignCustomer(customer))
    throw invalid('Customers outside El Salvador are invoiced with FEX.', ['documentType']);
}

/**
 * RN-VEN-012 / RN-PRE-004: el precio sale de la lista aplicable. Un precio manual, sin
 * precio aprobado o con neto bajo el mínimo exige `sales.override_price`.
 */
export function resolveLinePrice({ applicable, requestedUnitPrice, discountPercent = 0, canOverride, productLabel }) {
  if (requestedUnitPrice === undefined || requestedUnitPrice === null) {
    if (!applicable) throw invalid(`${productLabel} has no approved price in the price list. Enter a manual price.`, ['unitPrice'], { reason: 'NO_APPROVED_PRICE' });
    requestedUnitPrice = applicable.unitPrice;
  }
  const unitPrice = d(requestedUnitPrice).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  const net = unitPrice.times(d(100).minus(d(discountPercent))).dividedBy(100);
  const overridden = !applicable || !unitPrice.equals(d(applicable.unitPrice)) || net.lessThan(d(applicable.minUnitPrice));
  if (overridden && !canOverride)
    throw forbidden(`${productLabel}: manual prices, prices without approval, or below the minimum require the price override permission.`, { reason: 'PRICE_OVERRIDE_REQUIRED' });
  return {
    unitPrice,
    listUnitPrice: applicable ? d(applicable.unitPrice) : null,
    minUnitPrice: applicable ? d(applicable.minUnitPrice) : null,
    priceOverridden: overridden,
  };
}

/** Fecha local de El Salvador como Date UTC a medianoche (para columnas DATE). */
export function todayInElSalvador(now = new Date()) {
  const text = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/El_Salvador', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return new Date(`${text}T00:00:00.000Z`);
}
export const addDays = (date, days) => new Date(date.getTime() + days * 86_400_000);
