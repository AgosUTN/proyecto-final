import pdfmake from 'pdfmake';
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { toDataURL } from 'qrcode';
import { CondicionIva } from '../../shared/condicion-iva';
import { cuitConGuiones } from '../../shared/cuit';
import { centavosAMonto } from '../../shared/dinero';
import { NOMBRE_PROVINCIA } from '../../shared/direccion';
import { diaEnArgentina } from '../../shared/fecha';
import { codigoDeComprobante, documentoDelReceptor } from '../arca/codigos';
import { direccionDelQr } from '../arca/qr';
import { NombreCanalVenta } from '../canales-venta/canal-venta.entity';
import type { LineaVenta } from '../ventas/linea-venta.entity';
import { numeroDeVenta } from '../ventas/numero-venta';
import { lineasDe } from '../ventas/venta.entity';
import { ivaDe } from '../ventas/ventas.calculo';
import { type Comprobante, LetraComprobante, TipoAutorizacion, TipoComprobante } from './comprobante.entity';
import { alicuotasDe, preciosIncluyenIva as preciosDeVentaIncluyenIva } from './comprobantes.alicuotas';
import { denominacionDeComprobante, numeroDeComprobante } from './numero-comprobante';
import { CONDICION, DOCUMENTO, MEDIO } from './textos';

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
  /** Datos que exige una factura; los que faltan no figuran. */
  domicilioComercial: string | null;
  ingresosBrutos: string | null;
  /** Fecha sin hora. */
  inicioActividades: string | null;
  /** Los códigos de autorización son de prueba y no tienen validez fiscal: simulador u homologación de ARCA. */
  autorizacionDePrueba?: boolean;
}

const ZONA = 'America/Argentina/Buenos_Aires';
const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const fechaCorta = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric' });
const horaCorta = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });

const importe = (centavos: number) => moneda.format(centavosAMonto(centavos));
const porcentaje = (valor: number) => `${String(valor).replace('.', ',')} %`;
/** `2026-12-31` → `31/12/2026`. */
const diaCorto = (dia: string) => dia.split('-').reverse().join('/');

const TITULO: Record<TipoComprobante, string> = {
  [TipoComprobante.FACTURA]: 'Factura',
  [TipoComprobante.NOTA_CREDITO]: 'Nota de crédito',
  [TipoComprobante.NOTA_DEBITO]: 'Nota de débito',
  [TipoComprobante.TICKET]: 'Ticket',
};

const CANAL: Record<NombreCanalVenta, string> = {
  [NombreCanalVenta.MOSTRADOR]: 'Mostrador',
  [NombreCanalVenta.MERCADO_LIBRE]: 'Mercado Libre',
  [NombreCanalVenta.ECOMMERCE_PROPIO]: 'Tienda online',
  [NombreCanalVenta.REDES_SOCIALES]: 'Redes sociales',
  [NombreCanalVenta.VENTA_MANUAL_MAYORISTA]: 'Venta mayorista',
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
  const renglones = lineasDe(c.venta).map((linea): Renglon => {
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
    const ivaLineas = lineasDe(c.venta).reduce(
      (total, linea) => total + ivaDe(linea.subtotal, linea.alicuotaIva, incluyen),
      0,
    );
    const ivaEnvio = c.venta.totalImpuestos - ivaLineas;
    const envio = sinIva
      ? c.venta.totalEnvio - (incluyen ? ivaEnvio : 0)
      : c.venta.totalEnvio + (incluyen ? 0 : ivaEnvio);
    renglones.push({ codigo: '', descripcion: 'Envío', cantidad: '1', precio: importe(envio), descuento: '', subtotal: importe(envio) });
  }
  return renglones;
}

/** Totales al pie. La letra A discrimina el IVA por alícuota; las demás informan solo el total. */
function totalesDe(c: Comprobante): [string, string][] {
  if (c.letra !== LetraComprobante.A) return [['Importe total', importe(c.importeTotal)]];
  return [
    ['Importe neto gravado', importe(c.importeNeto)],
    ...(c.importeExento ? ([['Importe exento', importe(c.importeExento)]] as [string, string][]) : []),
    ...alicuotasDe(c).map((a): [string, string] => [`IVA ${porcentaje(a.alicuota)}`, importe(a.iva)]),
    ['Importe total', importe(c.importeTotal)],
  ];
}

const celda = (text: string, extra: Record<string, unknown> = {}): TableCell => ({ text, ...extra });

/** Renglón «Etiqueta: valor», con la etiqueta destacada. Sin valor, no se incluye. */
const dato = (etiqueta: string, valor: string | null | undefined): Content[] =>
  valor ? [{ text: [{ text: `${etiqueta}: `, bold: true }, valor] }] : [];

/** Líneas finas de los recuadros. */
const LINEA_FINA = { hLineWidth: () => 0.5, vLineWidth: () => 0.5 };

/** Recuadro de ancho completo con su contenido en una o dos columnas. */
const recuadro = (...columnas: Content[][]): Content => ({
  margin: [0, 6, 0, 0],
  layout: LINEA_FINA,
  table: {
    widths: columnas.map(() => '*'),
    body: [
      columnas.map((stack, i) => ({
        stack,
        margin: [4, 4, 4, 4],
        border: [i === 0, true, i === columnas.length - 1, true],
      })),
    ],
  },
});

/** Domicilio del receptor. Solo se conoce el de un cliente mayorista. */
function domicilioDelReceptor(c: Comprobante): string | null {
  const direccion = c.venta.clienteMayorista?.direccionFiscal;
  if (!direccion) return null;
  const interior = [
    direccion.piso ? `piso ${direccion.piso}` : null,
    direccion.departamento ? `depto. ${direccion.departamento}` : null,
  ].filter(Boolean);
  return [
    [`${direccion.calle} ${direccion.numero}`, ...interior].join(', '),
    `${direccion.localidad}, ${NOMBRE_PROVINCIA[direccion.provincia]}`,
  ].join(' - ');
}

/**
 * IVA contenido en el precio, que las facturas y las notas B informan al consumidor (Ley 27.743). El negocio no vende
 * productos alcanzados por otros impuestos nacionales indirectos.
 */
function transparenciaFiscal(c: Comprobante): Content[] {
  if (c.letra !== LetraComprobante.B) return [];
  return [
    { text: 'Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)', bold: true },
    { text: `IVA Contenido: ${importe(c.importeIva)}` },
    { text: `Otros Impuestos Nacionales Indirectos: ${importe(0)}` },
  ];
}

/** Comprobante que una nota modifica y por qué motivo (RG 4540). */
function ajusteDe(c: Comprobante): Content[] {
  const original = c.comprobanteOriginal;
  if (!original) return [];
  const venta = numeroDeVenta(c.venta.id);
  return [
    recuadro([
      ...dato('Comprobante asociado', `${denominacionDeComprobante(original)} del ${fechaCorta.format(original.fechaEmision)}`),
      ...dato('Motivo', esPorElTotal(c) ? `Anulación total de la venta ${venta}` : `Devolución parcial de la venta ${venta}`),
    ]),
  ];
}

/**
 * Factura o nota en hoja A4, con la disposición y los datos que exige ARCA (RG 1415): el negocio a la izquierda, la
 * letra y su código al centro, y la numeración a la derecha. La nota de un ticket es un documento interno: lleva la
 * letra X y la leyenda que aclara que no es una factura. El código QR va al pie, junto al CAE.
 */
function hojaDe(c: Comprobante, emisor: EmisorDeComprobante, codigoQr: string | null): TDocumentDefinitions {
  const interno = c.letra === LetraComprobante.NO_APLICA;
  const codigo = codigoDeComprobante(c.tipo, c.letra);
  const renglones = renglonesDe(c);
  const totales = totalesDe(c);
  const encabezado = { bold: true, fillColor: '#eeeeee' };
  const derecha = { alignment: 'right' };

  const contenido: Content[] = [
    {
      layout: LINEA_FINA,
      table: {
        widths: ['*', 60, '*'],
        body: [
          [{ text: 'ORIGINAL', bold: true, alignment: 'center', colSpan: 3, margin: [0, 2, 0, 1] }, '', ''],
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
              margin: [4, 0, 4, 0],
              layout: LINEA_FINA,
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      margin: [0, 3, 0, 0],
                      stack: [
                        { text: interno ? 'X' : c.letra, fontSize: 24, bold: true, lineHeight: 1 },
                        ...(codigo === null ? [] : [{ text: `Cód. ${String(codigo).padStart(2, '0')}`, fontSize: 7 }]),
                      ],
                    },
                  ],
                ],
              },
            },
            {
              border: [false, true, true, true],
              margin: [12, 8, 4, 8],
              stack: [
                { text: TITULO[c.tipo], fontSize: 14, bold: true, margin: [0, 0, 0, 2] },
                { text: `N.º ${numeroDeComprobante(c.puntoVenta, c.numero)}`, fontSize: 11, bold: true, margin: [0, 0, 0, 4] },
                ...dato('Fecha de emisión', fechaCorta.format(c.fechaEmision)),
                ...dato('CUIT', cuitConGuiones(c.cuitEmisor)),
                ...dato('Ingresos Brutos', emisor.ingresosBrutos),
                ...dato('Inicio de actividades', emisor.inicioActividades ? diaCorto(emisor.inicioActividades) : null),
              ],
            },
          ],
        ],
      },
    },
    ...(interno
      ? [{ text: 'DOCUMENTO NO VÁLIDO COMO FACTURA', bold: true, alignment: 'center' as const, margin: [0, 6, 0, 0] as [number, number, number, number] }]
      : []),
    recuadro(
      [
        ...dato('Nombre o razón social', c.razonSocialReceptor),
        ...dato('Identificación', identificacionDe(c)),
        ...dato('Domicilio', domicilioDelReceptor(c)),
        ...dato('Condición frente al IVA', CONDICION[c.condicionIvaReceptor ?? CondicionIva.CONSUMIDOR_FINAL]),
      ],
      [
        ...dato('Condición de venta', MEDIO[c.venta.medioPago.nombre]),
        ...dato('Venta', `${numeroDeVenta(c.venta.id)}, ${CANAL[c.venta.canal.nombre]}`),
      ],
    ),
    ...ajusteDe(c),
    {
      margin: [0, 6, 0, 0],
      layout: 'lightHorizontalLines',
      table: {
        headerRows: 1,
        widths: [80, '*', 42, 68, 50, 68],
        body: [
          [
            celda('Código', encabezado),
            celda('Descripción', encabezado),
            celda('Cantidad', { ...encabezado, ...derecha }),
            celda('Precio unitario', { ...encabezado, ...derecha }),
            celda('Descuento', { ...encabezado, ...derecha }),
            celda('Subtotal', { ...encabezado, ...derecha }),
          ],
          ...renglones.map((r) => [
            celda(r.codigo),
            celda(r.descripcion),
            celda(r.cantidad, derecha),
            celda(r.precio, derecha),
            celda(r.descuento, derecha),
            celda(r.subtotal, derecha),
          ]),
        ],
      },
    },
    {
      margin: [0, 16, 0, 0],
      columns: [
        { width: '*', stack: transparenciaFiscal(c) },
        {
          width: 220,
          layout: 'noBorders',
          table: {
            widths: ['*', 90],
            body: totales.map(([etiqueta, valor]) => {
              const destacado = etiqueta === 'Importe total' ? { bold: true, fontSize: 11 } : {};
              return [celda(etiqueta, destacado), celda(valor, { ...destacado, ...derecha })];
            }),
          },
        },
      ],
    },
    ...(interno
      ? []
      : [
          codigoQr
            ? {
                margin: [0, 24, 0, 0] as [number, number, number, number],
                columnGap: 12,
                columns: [
                  { width: 84, image: codigoQr, fit: [84, 84] as [number, number] },
                  { width: '*', margin: [0, 22, 0, 0] as [number, number, number, number], stack: leyendasDe(c, emisor).map((text) => ({ text })) },
                ],
              }
            : {
                stack: leyendasDe(c, emisor).map((text) => ({ text })),
                margin: [0, 24, 0, 0] as [number, number, number, number],
                alignment: 'center' as const,
              },
        ]),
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
    ...(c.fechaCorreccion
      ? [{ text: `Corregido el ${fechaCorta.format(c.fechaCorreccion)} ${horaCorta.format(c.fechaCorreccion)}` }]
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
 * con variante y producto, y el comprobante original en las notas. El ticket va en tira de 80 mm; las facturas y todas
 * las notas, en hoja A4, con su código QR si ARCA las autorizó.
 */
export async function generarPdf(comprobante: Comprobante, emisor: EmisorDeComprobante): Promise<Buffer> {
  const definicion =
    comprobante.tipo === TipoComprobante.TICKET
      ? tiraDe(comprobante, emisor)
      : hojaDe(comprobante, emisor, await codigoQrDe(comprobante));
  return pdfmake.createPdf(definicion).getBuffer();
}
