import { AppError } from '../../core/errors/app-error.js';
import { errorCodes } from '../../core/errors/error-codes.js';

/** Tipos de documento y su código DTE del MH (ERS v1.1 §6.13.2). */
export const salesDocumentTypes = Object.freeze(['FCF', 'CCF', 'FEX', 'NR', 'NC', 'ND']);
export const mhDocumentCodes = Object.freeze({ FCF: '01', CCF: '03', NR: '04', NC: '05', ND: '06', FEX: '11' });
/** Correlativos que se crean con cada punto de venta (NC/ND pertenecen a Devoluciones). */
export const defaultSequenceTypes = Object.freeze(['FCF', 'CCF', 'FEX', 'NR']);
export const mhCodePattern = /^[A-Z0-9]{4}$/;

/**
 * Número de control DTE: `DTE-{tipo}-{establecimiento}{punto de venta}-{correlativo de 15 dígitos}`
 * (31 caracteres).
 */
export function buildControlNumber(documentType, mhEstablishmentCode, mhPointOfSaleCode, number) {
  const code = mhDocumentCodes[documentType];
  if (!code) throw new TypeError(`Unknown document type: ${documentType}`);
  return `DTE-${code}-${mhEstablishmentCode}${mhPointOfSaleCode}-${String(number).padStart(15, '0')}`;
}

/**
 * RN-VEN-006: reserva el siguiente correlativo con bloqueo de fila. Debe llamarse
 * dentro de la transacción de emisión; si la transacción falla no se consume el número.
 */
export async function reserveDocumentNumber(client, companyId, pointOfSaleId, documentType) {
  const rows = await client.$queryRaw`SELECT id, next_number AS nextNumber FROM document_sequences WHERE company_id = ${companyId} AND point_of_sale_id = ${pointOfSaleId} AND document_type = ${documentType} FOR UPDATE`;
  if (!rows.length) throw new AppError({
    code: errorCodes.conflict, statusCode: 409,
    message: `The point of sale has no ${documentType} sequence configured.`,
  });
  const number = BigInt(rows[0].nextNumber);
  await client.documentSequence.update({ where: { id: Number(rows[0].id) }, data: { nextNumber: number + 1n } });
  return number;
}
