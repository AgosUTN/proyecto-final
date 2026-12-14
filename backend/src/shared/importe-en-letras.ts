const UNIDADES = [
  '', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece',
  'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós',
  'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve',
];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = [
  '', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos',
  'novecientos',
];

function hastaMil(n: number): string {
  if (n === 100) return 'cien';
  const resto = n % 100;
  const decenas =
    resto < 30 ? UNIDADES[resto] : `${DECENAS[Math.floor(resto / 10)]}${resto % 10 ? ` y ${UNIDADES[resto % 10]}` : ''}`;
  return [CENTENAS[Math.floor(n / 100)], decenas].filter(Boolean).join(' ');
}

/** Delante de «mil», «millones» o el sustantivo, «uno» se apocopa: «veintiún mil». */
const apocopar = (texto: string) => texto.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');

function enLetras(n: number): string {
  if (n === 0) return 'cero';
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  return [
    millones === 1 ? 'un millón' : millones > 1 ? `${apocopar(enLetras(millones))} millones` : '',
    miles === 1 ? 'mil' : miles > 1 ? `${apocopar(hastaMil(miles))} mil` : '',
    hastaMil(n % 1000),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Importe en centavos escrito en letras, como lo lleva un recibo: «dieciocho mil con 50/100». */
export function importeEnLetras(centavos: number): string {
  return `${enLetras(Math.floor(centavos / 100))} con ${String(centavos % 100).padStart(2, '0')}/100`;
}
