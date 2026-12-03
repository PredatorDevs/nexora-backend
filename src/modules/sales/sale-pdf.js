import pdfmake from 'pdfmake';
// Registra fuentes y políticas de acceso de pdfmake.
import '../purchase-requests/purchase-request-pdf.js';
import { amountInWords } from '../sales-shared/amount-in-words.js';

const money = (value) => `$${Number(value).toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (value) => Number(value).toLocaleString('es-SV', { maximumFractionDigits: 4 });
const titles = { FCF: 'FACTURA', CCF: 'COMPROBANTE DE CRÉDITO FISCAL', FEX: 'FACTURA DE EXPORTACIÓN' };
const taxLabels = { TAXED: 'G', EXEMPT: 'E', NON_SUBJECT: 'NS' };
const right = (text, extra = {}) => ({ text, alignment: 'right', ...extra });
const round2 = (value) => Math.round(value * 100) / 100;

/**
 * Representación gráfica del documento (§6.13.7). En FCF los precios se muestran con IVA
 * incluido y el IVA no se desglosa (RN-VEN-003); en CCF se desglosa con retención/percepción.
 */
export function buildSaleDocument({ sale: s, company }) {
  const dateTime = new Intl.DateTimeFormat(company.locale || 'es-SV', { timeZone: company.timezone || 'America/El_Salvador', dateStyle: 'medium', timeStyle: 'short' });
  const c = s.customerSnapshot ?? { code: s.customer.code, legalName: s.customer.legalName };
  const fcf = s.documentType === 'FCF';
  const rate = Number(s.vatRate);
  const shown = (line, field) => (fcf && line.taxClassification === 'TAXED' ? Number(line[field]) * (1 + rate) : Number(line[field]));
  const totals = fcf
    ? [['Ventas gravadas (IVA incluido)', round2(Number(s.taxableTotal) + Number(s.vatTotal))], ['Ventas exentas', s.exemptTotal], ['Ventas no sujetas', s.nonSubjectTotal]]
    : [
      ['Sumas', s.subtotal], ['Descuentos', s.discountTotal], ['Ventas gravadas', s.taxableTotal], ['Ventas exentas', s.exemptTotal],
      ['Ventas no sujetas', s.nonSubjectTotal], [`IVA ${Math.round(rate * 100)}%`, s.vatTotal],
      ...(Number(s.vatWithheld) ? [['(-) IVA retenido', s.vatWithheld]] : []),
      ...(Number(s.vatPerceived) ? [['(+) IVA percibido', s.vatPerceived]] : []),
    ];
  const draft = !s.dteControlNumber;
  return {
    pageSize: 'LETTER',
    pageMargins: [36, 36, 36, 48],
    info: { title: `${titles[s.documentType] ?? 'Venta'} ${s.dteControlNumber ?? s.code}`, author: company.legalName },
    ...(draft || ['CANCELLED', 'VOIDED'].includes(s.status)
      ? { watermark: { text: draft ? 'BORRADOR' : 'ANULADO', opacity: 0.12, bold: true } } : {}),
    footer: (page, count) => ({ text: `Página ${page} de ${count}`, alignment: 'center', fontSize: 8, color: '#666666' }),
    content: [
      {
        columns: [
          { stack: [
            { text: company.commercialName || company.legalName, bold: true, fontSize: 14 },
            { text: company.legalName, fontSize: 8 },
            { text: `NIT ${company.nit ?? '—'} · NRC ${company.nrc ?? '—'}`, fontSize: 8 },
            { text: [company.addressLine, company.phone, company.email].filter(Boolean).join(' · '), fontSize: 8 },
          ] },
          { width: 250, stack: [
            right(titles[s.documentType] ?? 'VENTA', { bold: true, fontSize: 13 }),
            right(`Número de control: ${s.dteControlNumber ?? '—'}`, { fontSize: 8 }),
            right(`Código de generación: ${s.dteGenerationCode ?? '—'}`, { fontSize: 8 }),
            right(`Interno: ${s.code} · ${s.pointOfSale?.name ?? ''}`, { fontSize: 8 }),
            right(`Fecha: ${s.saleDate ? dateTime.format(new Date(s.saleDate)) : '—'}`, { fontSize: 8 }),
          ] },
        ],
      },
      {
        margin: [0, 12, 0, 8], layout: 'noBorders',
        table: { widths: ['*', '*'], body: [[
          { stack: [
            { text: 'Receptor', bold: true }, `${c.code} · ${c.legalName}`,
            `${c.documentType ?? ''} ${c.documentNumber ?? ''}${c.nrc ? ` · NRC ${c.nrc}` : ''}`.trim(),
            ...(c.economicActivity ? [`Actividad: ${c.economicActivity.name}`] : []),
            ...(c.address ? [c.address] : []),
            ...(s.receiverName ? [`Recibe: ${s.receiverName} ${s.receiverDocument ?? ''}`] : []),
          ] },
          { stack: [
            { text: 'Condiciones', bold: true },
            `Condición: ${s.paymentCondition === 'CREDIT' ? `Crédito ${s.creditDays} días` : 'Contado'}`,
            ...(s.dueDate ? [`Vence: ${String(s.dueDate).slice(0, 10)}`] : []),
            `Sucursal: ${s.branch.name}`,
            ...(s.seller ? [`Vendedor: ${s.seller.firstNames} ${s.seller.lastNames}`] : []),
            ...(s.salesQuotation ? [`Cotización: ${s.salesQuotation.code}`] : []),
          ] },
        ]] },
      },
      {
        layout: 'lightHorizontalLines', fontSize: 8,
        table: { headerRows: 1, widths: [18, 60, '*', 40, 35, 60, 35, 65, 18], body: [
          ['#', 'Código', 'Descripción', 'Cant.', 'Unidad', fcf ? 'Precio' : 'Precio s/IVA', 'Desc.%', 'Monto', 'T'].map((text) => ({ text, bold: true, fillColor: '#eeeeee' })),
          ...s.details.map((l) => [
            l.lineNumber, l.product.internalCode, l.notes ? `${l.description}\n${l.notes}` : l.description,
            right(qty(l.quantity)), l.saleUnit?.code ?? '', right(money(shown(l, 'unitPrice'))), right(qty(l.discountPercent)),
            right(money(shown(l, 'lineSubtotal'))), taxLabels[l.taxClassification] ?? '',
          ]),
        ] },
      },
      {
        margin: [0, 8, 0, 0],
        columns: [
          { stack: [
            { text: 'Son:', bold: true }, s.amountInWords ?? amountInWords(s.total),
            ...(s.payments?.length ? [{ text: 'Pagos:', bold: true, margin: [0, 6, 0, 0] }, ...s.payments.map((p) => `${p.paymentMethod} ${money(p.amount)}${p.reference ? ` (${p.reference})` : ''}`)] : []),
            ...(s.notes ? [{ text: 'Notas:', bold: true, margin: [0, 6, 0, 0] }, s.notes] : []),
            { text: 'Representación gráfica sin validez tributaria mientras el DTE no sea transmitido al Ministerio de Hacienda.', fontSize: 7, color: '#666666', margin: [0, 6, 0, 0] },
          ] },
          { width: 220, layout: 'lightHorizontalLines', table: { widths: ['*', 80], body: [
            ...totals.map(([label, value]) => [label, right(money(value))]),
            [{ text: 'TOTAL A PAGAR', bold: true }, right(money(s.total), { bold: true })],
          ] } },
        ],
      },
    ],
    defaultStyle: { font: 'Roboto', fontSize: 9 },
  };
}

export function generateSalePdf(data) {
  return pdfmake.createPdf(buildSaleDocument(data)).getBuffer();
}
