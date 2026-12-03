import pdfmake from 'pdfmake';
// Registra fuentes y políticas de acceso de pdfmake.
import '../purchase-requests/purchase-request-pdf.js';
import { amountInWords } from '../sales-shared/amount-in-words.js';

const money = (value) => `$${Number(value).toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (value) => Number(value).toLocaleString('es-SV', { maximumFractionDigits: 4 });
const documentLabels = { FCF: 'Factura consumidor final', CCF: 'Comprobante de crédito fiscal', FEX: 'Factura de exportación' };
const taxLabels = { TAXED: 'G', EXEMPT: 'E', NON_SUBJECT: 'NS' };
const right = (text, extra = {}) => ({ text, alignment: 'right', ...extra });

export function buildSalesQuotationDocument({ quotation: q, company }) {
  const date = new Intl.DateTimeFormat(company.locale || 'es-SV', { timeZone: 'UTC', dateStyle: 'medium' });
  const c = q.customer;
  const totals = [
    ['Subtotal', q.subtotal], ['Descuentos', q.discountTotal], ['Ventas gravadas', q.taxableTotal],
    ['Ventas exentas', q.exemptTotal], ['Ventas no sujetas', q.nonSubjectTotal],
    [`IVA ${Math.round(Number(q.vatRate) * 100)}%`, q.vatTotal],
    ...(Number(q.vatWithheld) ? [['(-) IVA retenido', q.vatWithheld]] : []),
    ...(Number(q.vatPerceived) ? [['(+) IVA percibido', q.vatPerceived]] : []),
  ];
  const customerAddress = [c.addressLine, c.district?.name, c.municipality?.name, c.department?.name, c.country?.name].filter(Boolean).join(', ');
  return {
    pageSize: 'LETTER',
    pageMargins: [36, 36, 36, 48],
    info: { title: `Cotización ${q.code}`, author: company.legalName },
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
          { width: 200, stack: [
            right('COTIZACIÓN', { bold: true, fontSize: 16 }), right(q.code),
            right(`Fecha: ${date.format(q.quotationDate)}`), right(`Válida hasta: ${date.format(q.validUntil)}`),
          ] },
        ],
      },
      {
        margin: [0, 12, 0, 8],
        layout: 'noBorders',
        table: { widths: ['*', '*'], body: [[
          { stack: [
            { text: 'Cliente', bold: true }, `${c.code} · ${c.legalName}`,
            `${c.documentType ?? ''} ${c.documentNumber ?? ''}${c.nrc ? ` · NRC ${c.nrc}` : ''}`.trim(), customerAddress,
          ] },
          { stack: [
            { text: 'Condiciones', bold: true },
            `Documento previsto: ${documentLabels[q.intendedDocumentType] ?? q.intendedDocumentType}`,
            `Pago: ${q.paymentCondition === 'CREDIT' ? `Crédito ${q.creditDays} días` : 'Contado'}`,
            `Sucursal: ${q.branch.name}`,
            ...(q.seller ? [`Vendedor: ${q.seller.firstNames} ${q.seller.lastNames}`] : []),
          ] },
        ]] },
      },
      {
        layout: 'lightHorizontalLines',
        fontSize: 8,
        table: { headerRows: 1, widths: [18, 60, '*', 40, 40, 55, 35, 60, 18], body: [
          ['#', 'Código', 'Descripción', 'Cant.', 'Unidad', 'Precio', 'Desc.%', 'Subtotal', 'T'].map((text) => ({ text, bold: true, fillColor: '#eeeeee' })),
          ...q.details.map((l) => [
            l.lineNumber, l.product.internalCode, l.notes ? `${l.product.name}\n${l.notes}` : l.product.name,
            right(qty(l.quantity)), l.saleUnit?.code ?? '', right(money(l.unitPrice)), right(qty(l.discountPercent)),
            right(money(l.lineSubtotal)), taxLabels[l.taxClassification] ?? '',
          ]),
        ] },
      },
      {
        margin: [0, 8, 0, 0],
        columns: [
          { stack: [
            { text: 'Son:', bold: true }, amountInWords(q.total),
            ...(q.notes ? [{ text: 'Notas:', bold: true, margin: [0, 6, 0, 0] }, q.notes] : []),
            { text: 'G = gravado, E = exento, NS = no sujeto. Precios unitarios sin IVA. Sujeto a disponibilidad de existencias.', fontSize: 7, color: '#666666', margin: [0, 6, 0, 0] },
          ] },
          { width: 200, layout: 'lightHorizontalLines', table: { widths: ['*', 80], body: [
            ...totals.map(([label, value]) => [label, right(money(value))]),
            [{ text: 'TOTAL', bold: true }, right(money(q.total), { bold: true })],
          ] } },
        ],
      },
    ],
    defaultStyle: { font: 'Roboto', fontSize: 9 },
  };
}

export function generateSalesQuotationPdf(data) {
  return pdfmake.createPdf(buildSalesQuotationDocument(data)).getBuffer();
}
