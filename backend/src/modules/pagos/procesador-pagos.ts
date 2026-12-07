import type { NombreMedioPago } from '../medios-pago/medio-pago.entity';

/** Situación de un cobro en el procesador de pagos. */
export enum EstadoCobro {
  PENDIENTE = 'PENDIENTE',
  APROBADO = 'APROBADO',
  RECHAZADO = 'RECHAZADO',
}

/** Datos con los que se pide un cobro. */
export interface SolicitudCobro {
  /** Importe a cobrar, en centavos. */
  importe: number;
  medio: NombreMedioPago;
  /** Texto que identifica la operación ante el procesador y el cliente: «Venta V-00412». */
  descripcion: string;
}

/** Cobro creado en el procesador. */
export interface Cobro {
  /** Identificador del cobro en el procesador. Se guarda en `CUOTA.referencia_pago_externa` (RNS-CUO-05). */
  referencia: string;
  estado: EstadoCobro;
  /** Importe del cobro, en centavos. */
  importe: number;
}

/** Devolución de un cobro aprobado, total o parcial. */
export interface Reintegro {
  /** Identificador del reintegro en el procesador. */
  referencia: string;
  /** Importe reintegrado, en centavos. */
  importe: number;
}

/**
 * Procesador de pagos (convenciones, sección 7.7): cobra con los medios que tienen `requiere_procesamiento` y reintegra
 * esos cobros. Cada implementación habla con un procesador distinto; la que se usa la elige `PROCESADOR_PAGOS`. Quien
 * cobra no conoce cuál es. Los importes van en centavos.
 */
export interface ProcesadorPagos {
  /** Crea el cobro. Puede quedar PENDIENTE: su resultado se conoce con `consultarEstado`. */
  crearCobro(solicitud: SolicitudCobro): Promise<Cobro>;
  /** Estado actual de un cobro. `null` si la referencia no existe en el procesador. */
  consultarEstado(referencia: string): Promise<Cobro | null>;
  /**
   * Reintegra un cobro aprobado, por el importe indicado. `null` si la referencia no existe, el cobro no está aprobado
   * o el importe supera el del cobro.
   */
  reintegrar(referencia: string, importe: number): Promise<Reintegro | null>;
}
