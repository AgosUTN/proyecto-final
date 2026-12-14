import { randomUUID } from 'node:crypto';
import { EstadoCobro, type Cobro, type ProcesadorPagos, type Reintegro, type SolicitudCobro } from './procesador-pagos';

/** Referencia de un cobro simulado: `SIM-<centavos>-<identificador>`. Lleva el importe para resolverlo sin guardarlo. */
const FORMATO_REFERENCIA = /^SIM-(\d{1,15})-[0-9a-f-]{36}$/;

/** Vigencia informada de un cobro simulado, en milisegundos: la misma que la de Mercado Pago. No se controla. */
const VIGENCIA = 10 * 60_000;

/** Centavos con los que termina el importe de un cobro que el simulador rechaza. */
const CENTAVOS_DE_RECHAZO = 99;

/** Importe, en centavos, de una referencia simulada; `null` si no tiene el formato. */
function importeDe(referencia: string): number | null {
  const partes = FORMATO_REFERENCIA.exec(referencia);
  return partes ? Number(partes[1]) : null;
}

/**
 * Si el simulador rechaza un cobro de ese importe: los que terminan en ,99 (decisiones de implementación, CANAL_VENTA y
 * MEDIO_PAGO), para poder probar el rechazo.
 */
export function rechazaElSimulador(centavos: number): boolean {
  return centavos % 100 === CENTAVOS_DE_RECHAZO;
}

/**
 * Procesador de pagos simulado: no se comunica con ningún servicio y no guarda nada. El cobro queda PENDIENTE al
 * crearse, con un código QR de prueba, y se resuelve al consultarlo: APROBADO, o RECHAZADO si su importe termina en
 * ,99. Un cobro que no llegó a consultarse se cancela, y uno aprobado se reintegra siempre.
 */
export const procesadorSimulado: ProcesadorPagos = {
  async crearCobro(solicitud: SolicitudCobro): Promise<Cobro> {
    if (!Number.isSafeInteger(solicitud.importe) || solicitud.importe <= 0) {
      throw new RangeError(`El importe de ${solicitud.importe} centavos no es válido para un cobro.`);
    }
    const referencia = `SIM-${solicitud.importe}-${randomUUID()}`;
    return {
      referencia,
      estado: EstadoCobro.PENDIENTE,
      importe: solicitud.importe,
      qr: `Cobro simulado ${referencia}`,
      vencimiento: new Date(Date.now() + VIGENCIA),
    };
  },

  async consultarEstado(referencia: string): Promise<Cobro | null> {
    const importe = importeDe(referencia);
    if (importe === null) return null;
    return {
      referencia,
      estado: rechazaElSimulador(importe) ? EstadoCobro.RECHAZADO : EstadoCobro.APROBADO,
      importe,
    };
  },

  async cancelarCobro(referencia: string): Promise<boolean> {
    return importeDe(referencia) !== null;
  },

  async reintegrar(referencia: string, importe: number): Promise<Reintegro | null> {
    const cobro = await this.consultarEstado(referencia);
    if (!cobro || cobro.estado !== EstadoCobro.APROBADO) return null;
    if (!Number.isSafeInteger(importe) || importe <= 0 || importe > cobro.importe) return null;
    return { referencia: `SIM-R-${randomUUID()}`, importe };
  },
};
