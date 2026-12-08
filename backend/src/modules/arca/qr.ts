/** Dirección de ARCA que muestra los datos de un comprobante a partir de su código QR. */
const DIRECCION = 'https://www.afip.gob.ar/fe/qr/';
/** Versión del formato de los datos del código QR. */
const VERSION = 1;

/** Datos de un comprobante autorizado que lleva su código QR. Los importes van en centavos. */
export interface DatosDelQr {
  /** Fecha de emisión, `AAAA-MM-DD`. */
  fecha: string;
  cuitEmisor: string;
  puntoVenta: number;
  /** Código del tipo de comprobante de ARCA. */
  tipo: number;
  numero: number;
  importeTotal: number;
  /** Tipo y número de documento del receptor, con los códigos de ARCA. */
  documento: { tipo: number; numero: string };
  /** CAE del comprobante. */
  codigoAutorizacion: string;
}

/**
 * Dirección que codifica el QR de un comprobante electrónico: la de ARCA con los datos del comprobante en JSON,
 * codificados en base64. El orden y el nombre de cada dato son los que define ARCA.
 */
export function direccionDelQr(datos: DatosDelQr): string {
  const contenido = {
    ver: VERSION,
    fecha: datos.fecha,
    cuit: Number(datos.cuitEmisor),
    ptoVta: datos.puntoVenta,
    tipoCmp: datos.tipo,
    nroCmp: datos.numero,
    importe: datos.importeTotal / 100,
    moneda: 'PES',
    ctz: 1,
    tipoDocRec: datos.documento.tipo,
    nroDocRec: Number(datos.documento.numero),
    tipoCodAut: 'E',
    codAut: Number(datos.codigoAutorizacion),
  };
  return `${DIRECCION}?p=${Buffer.from(JSON.stringify(contenido), 'utf8').toString('base64')}`;
}
