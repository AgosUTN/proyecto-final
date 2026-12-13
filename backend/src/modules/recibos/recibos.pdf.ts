import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { CondicionIva } from '../../shared/condicion-iva';
import { cuitConGuiones } from '../../shared/cuit';
import { centavosAMonto } from '../../shared/dinero';
import { direccionEnUnaLinea } from '../../shared/direccion';
import { importeEnLetras } from '../../shared/importe-en-letras';
import { pdfmake } from '../../shared/pdf';
import { CONDICION, MEDIO } from '../comprobantes/textos';
import { numeroDeVenta } from '../ventas/numero-venta';
import { numeroDeRecibo, type Recibo } from './recibo.entity';

/** Datos del negocio que figuran en el recibo. */
export interface EmisorDeRecibo {
  razonSocial: string;
  cuit: string;
  condicionIva: CondicionIva;
  domicilioComercial: string | null;
  ingresosBrutos: string | null;
  /** Fecha sin hora. */
  inicioActividades: string | null;
}

const ZONA = 'America/Argentina/Buenos_Aires';
const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const fechaCorta = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric' });
const importe = (centavos: number) => moneda.format(centavosAMonto(centavos));
/** `2026-12-31` → `31/12/2026`. */
const diaCorto = (dia: string) => dia.split('-').reverse().join('/');
const dato = (etiqueta: string, valor: string | null | undefined): Content[] =>
  valor ? [{ text: [{ text: `${etiqueta}: `, bold: true }, valor] }] : [];
const LINEA_FINA = { hLineWidth: () => 0.5, vLineWidth: () => 0.5 };
const derecha = { alignment: 'right' as const };

/**
 * Recibo en hoja A4, con la letra X y la leyenda «DOCUMENTO NO VÁLIDO COMO FACTURA» que exige la RG 1415 a los
 * documentos que no son comprobantes fiscales. Requiere cargados el cliente y quien registró el cobro.
 */
export function generarPdfDeRecibo(r: Recibo, emisor: EmisorDeRecibo): Promise<Buffer> {
  const cliente = r.clienteMayorista;
  const numero = numeroDeRecibo(r.id);
  const encabezado = { bold: true, fillColor: '#eeeeee' };
  const contenido: Content[] = [
    {
      layout: LINEA_FINA,
      table: {
        widths: ['*', 60, '*'],
        body: [
          [
            {
              border: [true, true, false, true],
              margin: [6, 8, 4, 8],
              stack: [
                { text: emisor.razonSocial, fontSize: 14, bold: true, margin: [0, 0, 0, 8] },
                ...dato('Domicilio comercial', emisor.domicilioComercial),
                ...dato('Condición frente al IVA', CONDICION[emisor.condicionIva]),
              ],
            },
            {
              border: [false, true, false, true],
              alignment: 'center',
              layout: LINEA_FINA,
              table: { widths: ['*'], body: [[{ text: 'X', fontSize: 24, bold: true, margin: [0, 3, 0, 3] }]] },
            },
            {
              border: [false, true, true, true],
              margin: [12, 8, 4, 8],
              stack: [
                { text: 'Recibo', fontSize: 14, bold: true, margin: [0, 0, 0, 2] },
                { text: `N.º ${numero}`, fontSize: 11, bold: true, margin: [0, 0, 0, 4] },
                ...dato('Fecha', fechaCorta.format(r.fecha)),
                ...dato('CUIT', cuitConGuiones(emisor.cuit)),
                ...dato('Ingresos Brutos', emisor.ingresosBrutos),
                ...dato('Inicio de actividades', emisor.inicioActividades ? diaCorto(emisor.inicioActividades) : null),
              ],
            },
          ],
        ],
      },
    },
    { text: 'DOCUMENTO NO VÁLIDO COMO FACTURA', bold: true, alignment: 'center', margin: [0, 8, 0, 0] },
    ...(r.fechaAnulacion
      ? [
          {
            text: `RECIBO ANULADO el ${fechaCorta.format(r.fechaAnulacion)}`,
            bold: true,
            alignment: 'center' as const,
            margin: [0, 4, 0, 0] as [number, number, number, number],
          },
        ]
      : []),
    {
      margin: [0, 8, 0, 0],
      layout: LINEA_FINA,
      table: {
        widths: ['*', '*'],
        body: [
          [
            {
              margin: [4, 4, 4, 4],
              border: [true, true, false, true],
              stack: [
                ...dato('Recibido de', cliente.razonSocial),
                ...dato('CUIT', cuitConGuiones(cliente.cuit)),
                ...dato('Domicilio', cliente.direccionFiscal ? direccionEnUnaLinea(cliente.direccionFiscal) : null),
              ],
            },
            {
              margin: [4, 4, 4, 4],
              border: [false, true, true, true],
              stack: [
                ...dato('Medio de pago', MEDIO[r.medioPago]),
                ...dato('Referencia', r.referencia),
                ...dato('Registrado por', r.usuario.nombreUsuario),
              ],
            },
          ],
        ],
      },
    },
    {
      margin: [0, 10, 0, 0],
      layout: 'lightHorizontalLines',
      table: {
        headerRows: 1,
        widths: ['*', 60, 62, 76, 76, 76],
        body: [
          [
            { text: 'Concepto', ...encabezado },
            { text: 'Venta', ...encabezado },
            { text: 'Vencimiento', ...encabezado },
            { text: 'Saldo anterior', ...encabezado, ...derecha },
            { text: 'Cobrado', ...encabezado, ...derecha },
            { text: 'Saldo', ...encabezado, ...derecha },
          ],
          [
            `Cuota ${r.numeroCuota} de ${r.cantidadCuotas}`,
            numeroDeVenta(r.venta.id),
            diaCorto(r.fechaVencimiento),
            { text: importe(r.saldoAnterior), ...derecha },
            { text: importe(r.importe), ...derecha },
            { text: importe(r.saldoAnterior - r.importe), ...derecha },
          ],
        ],
      },
    },
    {
      margin: [0, 16, 0, 0],
      columns: [
        { width: '*', text: `Son pesos ${importeEnLetras(r.importe)}.` },
        { width: 'auto', text: `Importe recibido: ${importe(r.importe)}`, bold: true, fontSize: 11 },
      ],
    },
  ];
  const definicion: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 40],
    defaultStyle: { font: 'Helvetica', fontSize: 9, lineHeight: 1.2 },
    info: { title: `Recibo ${numero}`, author: emisor.razonSocial },
    content: contenido,
  };
  return pdfmake.createPdf(definicion).getBuffer();
}
