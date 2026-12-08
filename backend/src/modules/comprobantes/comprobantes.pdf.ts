import pdfmake from 'pdfmake';
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { toDataURL } from 'qrcode';
import { CondicionIva } from '../../shared/condicion-iva';
import { centavosAMonto } from '../../shared/dinero';
import { diaEnArgentina } from '../../shared/fecha';
import { TipoDocumento } from '../../shared/tipo-documento';
import { codigoDeComprobante, documentoDelReceptor } from '../arca/codigos';
import { direccionDelQr } from '../arca/qr';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import { NombreMedioPago } from '../medios-pago/medio-pago.entity';
import type { LineaVenta } from '../ventas/linea-venta.entity';
import { numeroDeVenta } from '../ventas/numero-venta';
import { ivaDe } from '../ventas/ventas.calculo';
import { type Comprobante, LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { preciosIncluyenIva as preciosDeVentaIncluyenIva } from './comprobantes.alicuotas';
import { denominacionDeComprobante, numeroDeComprobante } from './numero-comprobante';

/**
 * Archivo PDF de un comprobante (convenciones, sección 7.6). Usa las fuentes estándar de PDF, que no requieren
 * archivos, y no descarga ni lee recursos externos.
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

/** Datos del negocio que figuran en el comprobante. El CUIT es el del comprobante (`cuit_emisor`). */
export interface EmisorDeComprobante {
  razonSocial: string;
  condicionIva: CondicionIva;
  /** Los códigos de autorización son de prueba y no tienen validez fiscal: simulador u homologación de ARCA. */
  autorizacionDePrueba?: boolean;
}

const ZONA = 'America/Argentina/Buenos_Aires';
const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const fechaCorta = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric' });
const horaCorta = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });

const importe = (centavos: number) => moneda.format(centavosAMonto(centavos));
const porcentaje = (valor: number) => `${String(valor).replace('.', ',')} %`;
const cuitConGuiones = (cuit: string) => `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
/** `2026-12-31` → `31/12/2026`. */
const diaCorto = (dia: string) => dia.split('-').reverse().join('/');

const TITULO: Record<TipoComprobante, string> = {
  [TipoComprobante.FACTURA]: 'Factura',
  [TipoComprobante.NOTA_CREDITO]: 'Nota de crédito',
  [TipoComprobante.NOTA_DEBITO]: 'Nota de débito',
  [TipoComprobante.TICKET]: 'Ticket',
};

const CONDICION: Record<CondicionIva, string> = {
  [CondicionIva.RESPONSABLE_INSCRIPTO]: 'Responsable inscripto',
  [CondicionIva.MONOTRIBUTISTA]: 'Monotributista',
  [CondicionIva.CONSUMIDOR_FINAL]: 'Consumidor final',
  [CondicionIva.EXENTO]: 'Exento',
  [CondicionIva.NO_RESPONSABLE]: 'No responsable',
};

const MEDIO: Record<NombreMedioPago, string> = {
  [NombreMedioPago.EFECTIVO]: 'Efectivo',
  [NombreMedioPago.DEBITO]: 'Tarjeta de débito',
  [NombreMedioPago.CREDITO]: 'Tarjeta de crédito',
  [NombreMedioPago.TRANSFERENCIA]: 'Transferencia',
};

const CANAL: Record<NombreCanalVenta, string> = {
  [NombreCanalVenta.MOSTRADOR]: 'Mostrador',
  [NombreCanalVenta.MERCADO_LIBRE]: 'Mercado Libre',
  [NombreCanalVenta.ECOMMERCE_PROPIO]: 'Tienda online',
  [NombreCanalVenta.REDES_SOCIALES]: 'Redes sociales',
  [NombreCanalVenta.VENTA_MANUAL_MAYORISTA]: 'Venta mayorista',
};

const DOCUMENTO: Record<TipoDocumento, string> = {
  [TipoDocumento.DNI]: 'DNI',
  [TipoDocumento.CUIL]: 'CUIL',
  [TipoDocumento.CDI]: 'CDI',
  [TipoDocumento.PASAPORTE]: 'Pasaporte',
};

/** Producto con los atributos de su variante: «Copa de vino Rigolleau · Ámbar · 350 ml». */
function descripcionDe(linea: LineaVenta): string {
  const { variante } = linea;
  return [variante.producto.nombre, variante.color, variante.material, variante.tamanio].filter(Boolean).join(' · ');
}

/** Identificación del receptor: su CUIT o su documento; `null` si la venta no los informa. */
function identificacionDe(c: Comprobante): string | null {
  if (c.cuitReceptor) return `CUIT ${cuitConGuiones(c.cuitReceptor)}`;
  if (c.tipoDocumentoReceptor && c.numeroDocumentoReceptor) {
    return `${DOCUMENTO[c.tipoDocumentoReceptor]} ${c.numeroDocumentoReceptor}`;
  }
  return null;
}

/** Un comprobante está autorizado cuando tiene el código que otorgó ARCA. */
function estaAutorizado(c: Comprobante): boolean {
  return Boolean(c.tipoAutorizacion && c.tipoAutorizacion !== TipoAutorizacion.SIN_AUTORIZACION && c.codigoAutorizacion);
}

/** Leyendas sobre la validez del comprobante (RNS-CMP-06), una por renglón. */
function leyendasDe(c: Comprobante, emisor: EmisorDeComprobante): string[] {
  if (c.letra === LetraComprobante.NO_APLICA) return ['Comprobante interno. No válido como factura.'];
  if (!estaAutorizado(c)) return ['Comprobante pendiente de autorización de ARCA. Sin validez fiscal.'];
  return [
    `${c.tipoAutorizacion} N.º ${c.codigoAutorizacion}`,
    ...(c.fechaVencimientoAutorizacion
      ? [`Fecha de vencimiento del ${c.tipoAutorizacion}: ${diaCorto(c.fechaVencimientoAutorizacion)}`]
      : []),
    emisor.autorizacionDePrueba ? 'Autorización de prueba. Sin validez fiscal.' : 'Comprobante autorizado por ARCA.',
  ];
}

/**
 * Código QR de un comprobante autorizado, como imagen en una URL de datos: lleva a ARCA con los datos del comprobante.
 * `null` si el comprobante no está autorizado.
 */
async function codigoQrDe(c: Comprobante): Promise<string | null> {
  const tipo = codigoDeComprobante(c.tipo, c.letra);
  if (!estaAutorizado(c) || tipo === null) return null;
  const direccion = direccionDelQr({
    fecha: diaEnArgentina(c.fechaEmision),
    cuitEmisor: c.cuitEmisor,
    puntoVenta: c.puntoVenta,
    tipo,
    numero: c.numero,
    importeTotal: c.importeTotal,
    documento: documentoDelReceptor({
      cuit: c.cuitReceptor ?? null,
      tipoDocumento: c.tipoDocumentoReceptor ?? null,
      numeroDocumento: c.numeroDocumentoReceptor ?? null,
    }),
    codigoAutorizacion: c.codigoAutorizacion ?? '',
  });
  return toDataURL(direccion, { errorCorrectionLevel: 'M', margin: 0, width: 240 });
}

/**
 * Una nota de crédito por el total del comprobante original detalla las líneas de la venta; una parcial (devolución)
 * informa su importe en un único concepto.
 */
function esPorElTotal(c: Comprobante): boolean {
  return c.importeTotal === c.venta.totalNeto;
}

/** Los precios de la venta del comprobante incluyen el IVA (decisiones de implementación, VENTA). */
function preciosIncluyenIva(c: Comprobante): boolean {
  return preciosDeVentaIncluyenIva(c.venta);
}

interface Renglon {
  codigo: string;
  descripcion: string;
  cantidad: string;
  precio: string;
  descuento: string;
  subtotal: string;
}

/**
 * Renglones del comprobante. En la letra A los importes van sin IVA, que se discrimina al pie; en las demás, con el IVA
 * incluido.
 */
function renglonesDe(c: Comprobante): Renglon[] {
  if (!esPorElTotal(c)) {
    return [
      {
        codigo: '',
        descripcion: `Devolución parcial de la venta ${numeroDeVenta(c.venta.id)}`,
        cantidad: '1',
        precio: importe(c.letra === LetraComprobante.A ? c.importeNeto + c.importeExento : c.importeTotal),
        descuento: '',
        subtotal: importe(c.letra === LetraComprobante.A ? c.importeNeto + c.importeExento : c.importeTotal),
      },
    ];
  }

  const incluyen = preciosIncluyenIva(c);
  const sinIva = c.letra === LetraComprobante.A;
  /** Importe como se muestra en la letra del comprobante, a partir del importe como se registró en la venta. */
  const mostrar = (centavos: number, alicuota: number) => {
    const iva = ivaDe(centavos, alicuota, incluyen);
    if (sinIva) return incluyen ? centavos - iva : centavos;
    return incluyen ? centavos : centavos + iva;
  };

  // Todas las líneas de la venta, también las de una venta cancelada: el comprobante conserva lo que se vendió
  const renglones = c.venta.lineas.getItems().map((linea): Renglon => {
    const subtotal = mostrar(linea.subtotal, linea.alicuotaIva);
    const bruto = mostrar(linea.precioUnitarioVendido * linea.cantidad, linea.alicuotaIva);
    return {
      codigo: linea.variante.codigoSku,
      descripcion: descripcionDe(linea),
      cantidad: String(linea.cantidad),
      precio: importe(Math.round(bruto / linea.cantidad)),
      descuento: linea.descuentoAplicado ? porcentaje(linea.descuentoAplicado) : '',
      subtotal: importe(subtotal),
    };
  });
  if (c.venta.totalEnvio > 0) {
    // El envío lleva la alícuota general: su IVA es el que no corresponde a las líneas
    const ivaLineas = c.venta.lineas
      .getItems()
      .reduce((total, linea) => total + ivaDe(linea.subtotal, linea.alicuotaIva, incluyen), 0);
    const ivaEnvio = c.venta.totalImpuestos - ivaLineas;
    const envio = sinIva
      ? c.venta.totalEnvio - (incluyen ? ivaEnvio : 0)
      : c.venta.totalEnvio + (incluyen ? 0 : ivaEnvio);
    renglones.push({ codigo: '', descripcion: 'Envío', cantidad: '1', precio: importe(envio), descuento: '', subtotal: importe(envio) });
  }
  return renglones;
}

/** Totales al pie. La letra A discrimina el IVA; las demás informan el IVA contenido. */
function totalesDe(c: Comprobante): [string, string][] {
  if (c.letra === LetraComprobante.A) {
    return [
      ['Importe neto gravado', importe(c.importeNeto)],
      ...(c.importeExento ? ([['Importe exento', importe(c.importeExento)]] as [string, string][]) : []),
      ['IVA', importe(c.importeIva)],
      ['Total', importe(c.importeTotal)],
    ];
  }
  return [
    ['Total', importe(c.importeTotal)],
    ...(c.importeIva ? ([['IVA contenido', importe(c.importeIva)]] as [string, string][]) : []),
  ];
}

const celda = (text: string, extra: Record<string, unknown> = {}): TableCell => ({ text, ...extra });

/** Factura o nota en hoja A4. El código QR de un comprobante autorizado va al pie, junto a su CAE. */
function hojaDe(c: Comprobante, emisor: EmisorDeComprobante, codigoQr: string | null): TDocumentDefinitions {
  const identificacion = identificacionDe(c);
  const renglones = renglonesDe(c);
  const totales = totalesDe(c);
  const encabezado = { bold: true, fillColor: '#eeeeee' };

  const contenido: Content[] = [
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: emisor.razonSocial, fontSize: 14, bold: true },
            { text: `CUIT ${cuitConGuiones(c.cuitEmisor)}`, margin: [0, 4, 0, 0] },
            { text: CONDICION[emisor.condicionIva] },
          ],
        },
        {
          width: 44,
          table: { widths: [30], body: [[{ text: c.letra, fontSize: 22, bold: true, alignment: 'center' }]] },
        },
        {
          width: '*',
          alignment: 'right',
          stack: [
            { text: TITULO[c.tipo], fontSize: 14, bold: true },
            { text: `N.º ${numeroDeComprobante(c.puntoVenta, c.numero)}`, margin: [0, 4, 0, 0] },
            { text: `Fecha de emisión: ${fechaCorta.format(c.fechaEmision)}` },
          ],
        },
      ],
    },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5 }], margin: [0, 12, 0, 12] },
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: 'Receptor', bold: true },
            ...(c.razonSocialReceptor ? [{ text: c.razonSocialReceptor }] : []),
            ...(identificacion ? [{ text: identificacion }] : []),
            { text: CONDICION[c.condicionIvaReceptor ?? CondicionIva.CONSUMIDOR_FINAL] },
          ],
        },
        {
          width: '*',
          alignment: 'right',
          stack: [
            { text: `Venta ${numeroDeVenta(c.venta.id)}`, bold: true },
            { text: `Canal: ${CANAL[c.venta.canal.nombre]}` },
            { text: `Medio de pago: ${MEDIO[c.venta.medioPago.nombre]}` },
            ...(c.comprobanteOriginal
              ? [{ text: `Comprobante asociado: ${denominacionDeComprobante(c.comprobanteOriginal)}` }]
              : []),
          ],
        },
      ],
    },
    {
      margin: [0, 16, 0, 0],
      layout: 'lightHorizontalLines',
      table: {
        headerRows: 1,
        widths: [90, '*', 45, 75, 55, 75],
        body: [
          [
            celda('Código', encabezado),
            celda('Descripción', encabezado),
            celda('Cantidad', { ...encabezado, alignment: 'right' }),
            celda('Precio unitario', { ...encabezado, alignment: 'right' }),
            celda('Descuento', { ...encabezado, alignment: 'right' }),
            celda('Subtotal', { ...encabezado, alignment: 'right' }),
          ],
          ...renglones.map((r) => [
            celda(r.codigo),
            celda(r.descripcion),
            celda(r.cantidad, { alignment: 'right' }),
            celda(r.precio, { alignment: 'right' }),
            celda(r.descuento, { alignment: 'right' }),
            celda(r.subtotal, { alignment: 'right' }),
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
            body: totales.map(([etiqueta, valor]) => {
              const destacado = etiqueta === 'Total' ? { bold: true, fontSize: 11 } : {};
              return [celda(etiqueta, destacado), celda(valor, { ...destacado, alignment: 'right' })];
            }),
          },
        },
      ],
    },
    codigoQr
      ? {
          margin: [0, 24, 0, 0],
          columnGap: 12,
          columns: [
            { width: 84, image: codigoQr, fit: [84, 84] },
            { width: '*', margin: [0, 22, 0, 0], stack: leyendasDe(c, emisor).map((text) => ({ text })) },
          ],
        }
      : { stack: leyendasDe(c, emisor).map((text) => ({ text })), margin: [0, 24, 0, 0], alignment: 'center' },
  ];

  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 40],
    defaultStyle: { font: 'Helvetica', fontSize: 9, lineHeight: 1.2 },
    info: { title: denominacionDeComprobante(c), author: emisor.razonSocial },
    content: contenido,
  };
}

/** Ticket en papel de 80 mm, con el alto de su contenido. */
function tiraDe(c: Comprobante, emisor: EmisorDeComprobante): TDocumentDefinitions {
  const identificacion = identificacionDe(c);
  const renglones = renglonesDe(c);
  const separador: Content = {
    canvas: [{ type: 'line', x1: 0, y1: 0, x2: 203, y2: 0, lineWidth: 0.5, dash: { length: 2 } }],
    margin: [0, 6, 0, 6],
  };

  const contenido: Content[] = [
    { text: emisor.razonSocial, bold: true, fontSize: 10, alignment: 'center' },
    { text: `CUIT ${cuitConGuiones(c.cuitEmisor)}`, alignment: 'center' },
    { text: CONDICION[emisor.condicionIva], alignment: 'center' },
    separador,
    { text: `${TITULO[c.tipo]} N.º ${numeroDeComprobante(c.puntoVenta, c.numero)}`, bold: true },
    { text: `${fechaCorta.format(c.fechaEmision)} ${horaCorta.format(c.fechaEmision)} · Venta ${numeroDeVenta(c.venta.id)}` },
    ...(c.comprobanteOriginal
      ? [{ text: `Comprobante asociado: ${denominacionDeComprobante(c.comprobanteOriginal)}` }]
      : []),
    ...(c.razonSocialReceptor ? [{ text: c.razonSocialReceptor }] : []),
    ...(identificacion ? [{ text: identificacion }] : []),
    separador,
    ...renglones.map(
      (r): Content => ({
        margin: [0, 0, 0, 3],
        stack: [
          { text: r.descripcion },
          {
            columns: [
              { width: '*', text: `${r.cantidad} × ${r.precio}${r.descuento ? ` · -${r.descuento}` : ''}` },
              { width: 'auto', text: r.subtotal, alignment: 'right' },
            ],
          },
        ],
      }),
    ),
    separador,
    {
      columns: [
        { width: '*', text: 'Total', bold: true, fontSize: 10 },
        { width: 'auto', text: importe(c.importeTotal), bold: true, fontSize: 10, alignment: 'right' },
      ],
    },
    { text: `Medio de pago: ${MEDIO[c.venta.medioPago.nombre]}`, margin: [0, 3, 0, 0] },
    ...(c.venta.vendedor ? [{ text: `Atención: ${c.venta.vendedor.nombreUsuario}` }] : []),
    separador,
    { stack: leyendasDe(c, emisor).map((text) => ({ text })), alignment: 'center' },
  ];

  return {
    pageSize: { width: 227, height: 'auto' },
    pageMargins: [12, 12, 12, 12],
    defaultStyle: { font: 'Helvetica', fontSize: 8, lineHeight: 1.15 },
    info: { title: denominacionDeComprobante(c), author: emisor.razonSocial },
    content: contenido,
  };
}

/**
 * Genera el PDF de un comprobante. Requiere cargados la venta con su canal, su medio de pago, su vendedor y sus líneas
 * con variante y producto, y el comprobante original en las notas. El ticket y sus notas van en tira de 80 mm; las
 * facturas y sus notas, en hoja A4, con su código QR si ARCA las autorizó.
 */
export async function generarPdf(comprobante: Comprobante, emisor: EmisorDeComprobante): Promise<Buffer> {
  const definicion =
    comprobante.letra === LetraComprobante.NO_APLICA
      ? tiraDe(comprobante, emisor)
      : hojaDe(comprobante, emisor, await codigoQrDe(comprobante));
  return pdfmake.createPdf(definicion).getBuffer();
}
