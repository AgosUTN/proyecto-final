import pdfmake from 'pdfmake';

/**
 * Generador de PDF del sistema (convenciones, sección 7.6). Usa las fuentes estándar de PDF, que no requieren archivos,
 * y no descarga ni lee recursos externos.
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

export { pdfmake };
