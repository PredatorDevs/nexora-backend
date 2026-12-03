import { Prisma } from '@prisma/client';

const d = (value) => new Prisma.Decimal(value ?? 0);
const round = (value, places) => d(value).toDecimalPlaces(places, Prisma.Decimal.ROUND_HALF_UP);

/** Base sin IVA a partir de un precio con IVA incluido (FCF, §6.13.6). */
export function baseFromGross(grossPrice, vatRate) {
  return round(d(grossPrice).dividedBy(d(vatRate).plus(1)), 6);
}

/** RN-VEN-005 / §6.13.2: retención (cliente agente, empresa no gran contribuyente) y percepción. */
export function withholdingApplies({ documentType, settings, customer, taxableTotal }) {
  return documentType === 'CCF' && Boolean(customer?.isWithholdingAgent) && !settings.isLargeTaxpayer
    && d(taxableTotal).greaterThanOrEqualTo(settings.withholdingThreshold);
}
export function perceptionApplies({ documentType, settings, customer, taxableTotal }) {
  return documentType === 'CCF' && Boolean(settings.isLargeTaxpayer) && customer?.taxpayerType !== 'LARGE'
    && d(taxableTotal).greaterThanOrEqualTo(settings.withholdingThreshold);
}

/**
 * Totales de un documento de venta (ERS v1.1 §6.13.6). Montos de línea con 6 decimales,
 * totales de cabecera redondeados a 2. FEX: exportación gravada con tasa 0 %.
 */
export function calculateSalesDocument({ lines, documentType, vatRate, settings, customer }) {
  const rate = documentType === 'FEX' ? d(0) : d(vatRate);
  const computed = lines.map((line) => {
    const gross = round(d(line.quantity).times(line.unitPrice), 6);
    const discountAmount = round(gross.times(d(line.discountPercent)).dividedBy(100), 2);
    const lineSubtotal = gross.minus(discountAmount);
    const vatAmount = line.taxClassification === 'TAXED' ? round(lineSubtotal.times(rate), 6) : d(0);
    return { ...line, gross, discountAmount, lineSubtotal, vatAmount, lineTotal: lineSubtotal.plus(vatAmount) };
  });
  const sum = (items, key) => items.reduce((total, item) => total.plus(item[key]), d(0));
  const byClass = (type) => round(sum(computed.filter((line) => line.taxClassification === type), 'lineSubtotal'), 2);
  const taxableTotal = byClass('TAXED');
  const exemptTotal = byClass('EXEMPT');
  const nonSubjectTotal = byClass('NON_SUBJECT');
  const vatTotal = round(taxableTotal.times(rate), 2);
  const context = { documentType, settings, customer, taxableTotal };
  const vatWithheld = withholdingApplies(context) ? round(taxableTotal.times(settings.withholdingRate), 2) : d(0);
  const vatPerceived = perceptionApplies(context) ? round(taxableTotal.times(settings.perceptionRate), 2) : d(0);
  return {
    lines: computed,
    totals: {
      subtotal: round(sum(computed, 'gross'), 2),
      discountTotal: round(sum(computed, 'discountAmount'), 2),
      taxableTotal, exemptTotal, nonSubjectTotal, vatTotal, vatWithheld, vatPerceived,
      total: taxableTotal.plus(exemptTotal).plus(nonSubjectTotal).plus(vatTotal).minus(vatWithheld).plus(vatPerceived),
    },
  };
}
