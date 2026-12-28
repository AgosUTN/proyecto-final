import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { CondicionIva } from '../../shared/condicion-iva';
import { cuitConGuiones } from '../../shared/cuit';
import {
  diaCorto,
  fechaCorta,
  generarBuffer,
  importe,
  porcentaje,
  TEXTO_CONDICION_IVA,
} from '../../shared/pdf';
import { textoDeVencimientos } from '../condiciones-pago/condiciones-pago.vencimientos';
import { CondicionTributaria } from '../proveedores/proveedor.entity';
import type { LineaOrdenCompra } from './linea-orden-compra.entity';
import { EstadoOrdenCompra, type OrdenCompra } from './orden-compra.entity';

/**
 * Archivo PDF de una orden de compra emitida (convenciones, sección 7.6): hoja A4 con el estilo de la factura, la
 * configuración de `shared/pdf.ts` y ningún recurso externo. Refleja el estado de la orden al pedirlo.
 */

/** Datos del negocio que figuran en la cabecera: los datos fiscales completos. */
export interface EmisorDeOrden {
  razonSocial: string;
  cuit: string;
  condicionIva: CondicionIva;
}

const CONDICION_TRIBUTARIA: Record<CondicionTributaria, string> = {
  [CondicionTributaria.IVA]: 'Responsable inscripto',
  [CondicionTributaria.MONOTRIBUTO]: 'Monotributo',
  [CondicionTributaria.EXENTO]: 'Exento',
};

/** Producto con los atributos de su variante, como en el comprobante: «Copa de vino Rigolleau · Ámbar · 350 ml». */
function descripcionDe(linea: LineaOrdenCompra): string {
  const { variante } = linea;
  return [variante.producto.nombre, variante.color, variante.material, variante.tamanio].filter(Boolean).join(' · ');
}

const celda = (text: string, extra: Record<string, unknown> = {}): TableCell => ({ text, ...extra });

/**
 * Leyenda del estado, destacada bajo la cabecera: la orden cancelada y la cerrada con faltante, con su motivo. Las
 * demás no llevan leyenda.
 */
function leyendaDe(o: OrdenCompra): Content | null {
  const recuadro = (lineas: Content[]): Content => ({
    margin: [0, 0, 0, 12],
    table: { widths: ['*'], body: [[{ stack: lineas, margin: [8, 6, 8, 6] }]] },
  });
  if (o.estado === EstadoOrdenCompra.CANCELADA) {
    return recuadro([{ text: 'Orden cancelada', fontSize: 16, bold: true, alignment: 'center' }]);
  }
  if (o.estado === EstadoOrdenCompra.COMPLETADA_CON_FALTANTE) {
    return recuadro([
      { text: 'Cerrada con faltante', fontSize: 16, bold: true, alignment: 'center' },
      ...(o.fechaCierre ? [{ text: `Fecha de cierre: ${fechaCorta.format(o.fechaCierre)}`, alignment: 'center' }] : []),
      ...(o.motivoCierre ? [{ text: `Motivo: ${o.motivoCierre}`, margin: [0, 4, 0, 0] }] : []),
    ] as Content[]);
  }
  return null;
}

/** Orden en hoja A4. La tabla de líneas repite su encabezado en cada hoja; el pie lleva la leyenda y la página. */
function hojaDe(o: OrdenCompra, emisor: EmisorDeOrden): TDocumentDefinitions {
  const encabezado = { bold: true, fillColor: '#eeeeee' };
  const { proveedor } = o;
  const leyenda = leyendaDe(o);
  const plan = textoDeVencimientos(o);

  const contenido: Content[] = [
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: emisor.razonSocial, fontSize: 14, bold: true },
            { text: `CUIT ${cuitConGuiones(emisor.cuit)}`, margin: [0, 4, 0, 0] },
            { text: TEXTO_CONDICION_IVA[emisor.condicionIva] },
          ],
        },
        {
          width: '*',
          alignment: 'right',
          stack: [
            { text: 'Orden de compra', fontSize: 14, bold: true },
            { text: `N.º ${o.numeroOrden}`, margin: [0, 4, 0, 0] },
            { text: `Fecha de emisión: ${diaCorto(o.fechaEmision)}` },
            { text: `Entrega estimada: ${diaCorto(o.fechaEntregaEstimada)}` },
          ],
        },
      ],
    },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5 }], margin: [0, 12, 0, 12] },
    ...(leyenda ? [leyenda] : []),
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: 'Proveedor', bold: true },
            { text: proveedor.razonSocial },
            { text: `CUIT ${cuitConGuiones(proveedor.cuit)}` },
            { text: CONDICION_TRIBUTARIA[proveedor.condicionTributaria] },
            { text: proveedor.email },
            { text: proveedor.telefono },
          ],
        },
        {
          width: '*',
          alignment: 'right',
          stack: [
            { text: 'Condiciones', bold: true },
            { text: `Condición de pago: ${o.condicionPago.nombre}` },
            { text: o.cantidadCuotas === 1 ? '1 cuota' : `${o.cantidadCuotas} cuotas` },
            { text: plan },
            { text: `Interés por mora anual: ${porcentaje(o.tasaInteresMoraAnual)}` },
          ],
        },
      ],
    },
    {
      margin: [0, 16, 0, 0],
      layout: 'lightHorizontalLines',
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [95, '*', 50, 80, 80],
        body: [
          [
            celda('Código', encabezado),
            celda('Descripción', encabezado),
            celda('Cantidad', { ...encabezado, alignment: 'right' }),
            celda('Precio unitario', { ...encabezado, alignment: 'right' }),
            celda('Subtotal', { ...encabezado, alignment: 'right' }),
          ],
          ...o.lineas
            .getItems()
            .map((linea) => [
              celda(linea.variante.codigoSku),
              celda(descripcionDe(linea)),
              celda(String(linea.cantidadSolicitada), { alignment: 'right' }),
              celda(importe(linea.precioUnitario), { alignment: 'right' }),
              celda(importe(linea.subtotal), { alignment: 'right' }),
            ]),
        ],
      },
    },
    {
      margin: [0, 16, 0, 0],
      columns: [
        { width: '*', text: '' },
        {
          width: 220,
          layout: 'noBorders',
          table: {
            widths: ['*', 90],
            body: [
              [
                celda('Total', { bold: true, fontSize: 11 }),
                celda(importe(o.montoTotal), { bold: true, fontSize: 11, alignment: 'right' }),
              ],
            ],
          },
        },
      ],
    },
    ...(o.observaciones
      ? [{ margin: [0, 16, 0, 0], stack: [{ text: 'Observaciones', bold: true }, { text: o.observaciones }] } as Content]
      : []),
    ...(o.usuarioEmision ? [{ text: `Emitida por: ${o.usuarioEmision.nombreUsuario}`, margin: [0, 16, 0, 0] } as Content] : []),
  ];

  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 56],
    defaultStyle: { font: 'Helvetica', fontSize: 9, lineHeight: 1.2 },
    info: { title: `Orden de compra ${o.numeroOrden}`, author: emisor.razonSocial },
    content: contenido,
    footer: (pagina: number, paginas: number) => ({
      margin: [40, 16, 40, 0],
      fontSize: 8,
      columns: [
        { width: '*', text: 'Documento no válido como factura.' },
        { width: 'auto', text: `Página ${pagina} de ${paginas}`, alignment: 'right' },
      ],
    }),
  };
}

/**
 * Genera el PDF de una orden de compra. Requiere cargados el proveedor, la condición de pago, el usuario que la emitió y
 * las líneas con su variante y su producto.
 */
export function generarPdf(orden: OrdenCompra, emisor: EmisorDeOrden): Promise<Buffer> {
  return generarBuffer(hojaDe(orden, emisor));
}
