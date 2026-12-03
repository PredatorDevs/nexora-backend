const units = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ',
  'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE',
  'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const tens = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const hundreds = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function belowThousand(value) {
  if (value === 0) return '';
  if (value === 100) return 'CIEN';
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  let text = '';
  if (rest < 30) text = units[rest];
  else text = `${tens[Math.floor(rest / 10)]}${rest % 10 ? ` Y ${units[rest % 10]}` : ''}`;
  return [hundreds[hundred], text].filter(Boolean).join(' ');
}

/** Número entero en letras (español), apócope «UN» para importes. */
export function integerInWords(value) {
  if (value === 0) return 'CERO';
  const parts = [];
  const millions = Math.floor(value / 1_000_000);
  const thousands = Math.floor((value % 1_000_000) / 1000);
  const rest = value % 1000;
  if (millions) parts.push(millions === 1 ? 'UN MILLÓN' : `${integerInWords(millions)} MILLONES`);
  if (thousands) parts.push(thousands === 1 ? 'MIL' : `${belowThousand(thousands)} MIL`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(' ');
}

/** RN-VEN-016: «CIENTO VEINTITRÉS 45/100 DÓLARES». */
export function amountInWords(amount) {
  const cents = Math.round(Number(amount) * 100);
  const integer = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `${integerInWords(integer)} ${fraction}/100 ${integer === 1 ? 'DÓLAR' : 'DÓLARES'}`;
}
