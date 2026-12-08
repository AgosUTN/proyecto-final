import { CondicionIva } from '../../shared/condicion-iva';
import { TipoDocumento } from '../../shared/tipo-documento';
import { LetraComprobante, TipoComprobante } from '../comprobantes/comprobante.entity';

/**
 * Códigos con los que ARCA identifica cada dato de un comprobante (tablas de parámetros del servicio de facturación
 * electrónica). Los usan la solicitud de autorización y el código QR del comprobante.
 */
const TIPOS_DE_COMPROBANTE: Partial<Record<TipoComprobante, Partial<Record<LetraComprobante, number>>>> = {
  [TipoComprobante.FACTURA]: { [LetraComprobante.A]: 1, [LetraComprobante.B]: 6, [LetraComprobante.C]: 11 },
  [TipoComprobante.NOTA_DEBITO]: { [LetraComprobante.A]: 2, [LetraComprobante.B]: 7, [LetraComprobante.C]: 12 },
  [TipoComprobante.NOTA_CREDITO]: { [LetraComprobante.A]: 3, [LetraComprobante.B]: 8, [LetraComprobante.C]: 13 },
};

/** Código del tipo de comprobante: 1 para la factura A, 8 para la nota de crédito B. `null` si ARCA no lo autoriza. */
export function codigoDeComprobante(tipo: TipoComprobante, letra: LetraComprobante): number | null {
  return TIPOS_DE_COMPROBANTE[tipo]?.[letra] ?? null;
}

/** Tipo de documento del receptor identificado con su CUIT. */
export const DOCUMENTO_CUIT = 80;
/** Tipo de documento de un consumidor final que no se identifica; su número es 0. */
export const DOCUMENTO_SIN_IDENTIFICAR = 99;

const TIPOS_DE_DOCUMENTO: Record<TipoDocumento, number> = {
  [TipoDocumento.CUIL]: 86,
  [TipoDocumento.CDI]: 87,
  [TipoDocumento.PASAPORTE]: 94,
  [TipoDocumento.DNI]: 96,
};

/** Tipo y número de documento del receptor, como los espera ARCA. Los números van sin separadores. */
export function documentoDelReceptor(receptor: {
  cuit: string | null;
  tipoDocumento: TipoDocumento | null;
  numeroDocumento: string | null;
}): { tipo: number; numero: string } {
  if (receptor.cuit) return { tipo: DOCUMENTO_CUIT, numero: receptor.cuit };
  const numero = receptor.numeroDocumento?.replace(/\D/g, '');
  if (receptor.tipoDocumento && numero) return { tipo: TIPOS_DE_DOCUMENTO[receptor.tipoDocumento], numero };
  return { tipo: DOCUMENTO_SIN_IDENTIFICAR, numero: '0' };
}

const CONDICIONES_IVA: Record<CondicionIva, number> = {
  [CondicionIva.RESPONSABLE_INSCRIPTO]: 1,
  [CondicionIva.EXENTO]: 4,
  [CondicionIva.CONSUMIDOR_FINAL]: 5,
  [CondicionIva.MONOTRIBUTISTA]: 6,
  [CondicionIva.NO_RESPONSABLE]: 15,
};

/** Código de la condición frente al IVA del receptor. */
export function codigoDeCondicionIva(condicion: CondicionIva): number {
  return CONDICIONES_IVA[condicion];
}

const ALICUOTAS_IVA: ReadonlyMap<number, number> = new Map([
  [0, 3],
  [10.5, 4],
  [21, 5],
  [27, 6],
  [5, 8],
  [2.5, 9],
]);

/** Porcentajes de IVA que ARCA admite en un comprobante. */
export const ALICUOTAS_ADMITIDAS: readonly number[] = [...ALICUOTAS_IVA.keys()];

/** Código de una alícuota de IVA: 5 para el 21 %. `null` si ARCA no la admite. */
export function codigoDeAlicuota(alicuota: number): number | null {
  return ALICUOTAS_IVA.get(alicuota) ?? null;
}
