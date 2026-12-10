import type { CondicionIva } from '../../shared/condicion-iva';
import type { TipoDocumento } from '../../shared/tipo-documento';
import type { LetraComprobante, TipoComprobante } from '../comprobantes/comprobante.entity';

/** Base imponible e IVA de una alícuota de un comprobante, en centavos. */
export interface AlicuotaDeComprobante {
  /** Porcentaje de IVA: 21, 10.5, 0. */
  alicuota: number;
  base: number;
  iva: number;
}

/** Comprobante al que se asocia una nota de crédito o de débito. */
export interface ComprobanteAsociado {
  tipo: TipoComprobante;
  letra: LetraComprobante;
  puntoVenta: number;
  numero: number;
  /** Fecha de emisión, `AAAA-MM-DD`. */
  fecha: string;
}

/** Datos de un comprobante para solicitar su autorización. Los importes van en centavos. */
export interface SolicitudAutorizacion {
  cuitEmisor: string;
  puntoVenta: number;
  tipo: TipoComprobante;
  letra: LetraComprobante;
  numero: number;
  /** Fecha de emisión, `AAAA-MM-DD`. */
  fecha: string;
  importeNeto: number;
  importeExento: number;
  importeIva: number;
  importeTotal: number;
  /** IVA por alícuota. Sus bases suman el importe neto y sus importes, el IVA del comprobante. */
  alicuotas: AlicuotaDeComprobante[];
  receptor: {
    cuit: string | null;
    tipoDocumento: TipoDocumento | null;
    numeroDocumento: string | null;
    condicionIva: CondicionIva;
  };
  asociado: ComprobanteAsociado | null;
}

/** Respuesta de ARCA a una solicitud: el código de autorización (CAE) o el motivo del rechazo. */
export type ResultadoAutorizacion =
  | {
      aprobado: true;
      /** CAE: 14 dígitos. */
      codigo: string;
      /** Vencimiento del CAE, `AAAA-MM-DD`. */
      vencimiento: string;
    }
  | { aprobado: false; motivo: string };

/** Número de un comprobante ante ARCA: su emisor, su punto de venta, su tipo, su letra y su número. */
export interface NumeracionComprobante {
  cuitEmisor: string;
  puntoVenta: number;
  tipo: TipoComprobante;
  letra: LetraComprobante;
  numero: number;
}

/** Comprobante que ARCA tiene autorizado con un número: su CAE, su importe total en centavos y su receptor. */
export interface ComprobanteRegistrado {
  codigo: string;
  /** Vencimiento del CAE, `AAAA-MM-DD`. */
  vencimiento: string;
  importeTotal: number;
  /** Número de documento o CUIT del receptor; vacío si no lo tiene. */
  documento: string;
}

/**
 * Autorización de comprobantes ante ARCA (convenciones, sección 7.11). Cada implementación resuelve con la respuesta
 * de ARCA, aprobada o rechazada, y falla si no la obtiene: una caída del servicio, una respuesta que no se entiende o
 * una credencial que ARCA no acepta.
 */
export interface AutorizadorComprobantes {
  autorizar(solicitud: SolicitudAutorizacion): Promise<ResultadoAutorizacion>;
  /** Comprobante que ARCA tiene autorizado con esa numeración, o `null` si no lo tiene. */
  consultar(numeracion: NumeracionComprobante): Promise<ComprobanteRegistrado | null>;
}

/** ARCA no respondió la solicitud: el comprobante queda pendiente de autorización. */
export class ArcaNoDisponible extends Error {
  constructor(motivo: string, opciones?: ErrorOptions) {
    super(motivo, opciones);
    this.name = 'ArcaNoDisponible';
  }
}
