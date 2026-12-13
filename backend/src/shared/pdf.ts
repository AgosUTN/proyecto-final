import pdfmake from 'pdfmake';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { CondicionIva } from './condicion-iva';
import { centavosAMonto } from './dinero';

/**
 * Configuración y formatos comunes de los PDF que arma el sistema con `pdfmake` (convenciones, sección 7.6): los
 * comprobantes y las órdenes de compra. Usan las fuentes estándar de PDF, que no requieren archivos, y no descargan ni
 * leen recursos externos.
 */
const HELVETICA = {
  normal: 'Helvetica',
  bold: 'Helvetica-Bold',
  italics: 'Helvetica-Oblique',
  bolditalics: 'Helvetica-BoldOblique',
};
const FUENTES_ESTANDAR: ReadonlySet<string> = new Set(Object.values(HELVETICA));
pdfmake.addFonts({ Helvetica: HELVETICA });
pdfmake.setUrlAccessPolicy(() => false);
// pdfmake consulta esta política también por el nombre de las fuentes estándar, que no son archivos
pdfmake.setLocalAccessPolicy((ruta) => FUENTES_ESTANDAR.has(ruta));

const ZONA = 'America/Argentina/Buenos_Aires';
const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });

/** Fecha de un instante en Argentina: `31/12/2026`. */
export const fechaCorta = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Hora de un instante en Argentina, en 24 horas: `14:05`. */
export const horaCorta = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Importe en centavos como pesos: `$ 1.284.600,00`. */
export const importe = (centavos: number) => moneda.format(centavosAMonto(centavos));

/** Porcentaje con coma decimal: `36 %`, `3,5 %`. */
export const porcentaje = (valor: number) => `${String(valor).replace('.', ',')} %`;

/** Día calendario sin hora: `2026-12-31` → `31/12/2026`. */
export const diaCorto = (dia: string) => dia.split('-').reverse().join('/');

/** Condición frente al IVA, como figura en los documentos. */
export const TEXTO_CONDICION_IVA: Record<CondicionIva, string> = {
  [CondicionIva.RESPONSABLE_INSCRIPTO]: 'Responsable inscripto',
  [CondicionIva.MONOTRIBUTISTA]: 'Monotributista',
  [CondicionIva.CONSUMIDOR_FINAL]: 'Consumidor final',
  [CondicionIva.EXENTO]: 'Exento',
  [CondicionIva.NO_RESPONSABLE]: 'No responsable',
};

/** Genera el PDF de una definición de pdfmake. */
export function generarBuffer(definicion: TDocumentDefinitions): Promise<Buffer> {
  return pdfmake.createPdf(definicion).getBuffer();
}
