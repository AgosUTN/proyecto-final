import { env } from '../../config/env';
import { logger } from '../../shared/logger';
import {
  ArcaNoDisponible,
  type AutorizadorComprobantes,
  type ComprobanteRegistrado,
  type NumeracionComprobante,
  type ResultadoAutorizacion,
  type SolicitudAutorizacion,
} from './arca';
import { arcaSimulado } from './arca-simulado';
import { arcaWs } from './arca-ws';

/**
 * Implementaciones disponibles, por el valor de `SERVICIO_ARCA`. Los dos entornos de ARCA usan el mismo cliente, que
 * elige sus direcciones según la variable.
 */
const SERVICIOS: Record<typeof env.SERVICIO_ARCA, AutorizadorComprobantes> = {
  simulado: arcaSimulado,
  homologacion: arcaWs,
  produccion: arcaWs,
};

/** Autorización de comprobantes ante ARCA con el servicio configurado. Lo usa el servicio de comprobantes. */
export const arcaService = {
  /**
   * `true` si los códigos que otorga el servicio configurado no tienen validez fiscal: los del simulador y los del
   * entorno de homologación de ARCA.
   */
  dePrueba: env.SERVICIO_ARCA !== 'produccion',

  /**
   * Solicita la autorización de un comprobante. Resuelve con la respuesta de ARCA, aprobada o rechazada; si no la
   * obtiene, por el motivo que sea, registra el motivo y lanza `ArcaNoDisponible`.
   */
  async autorizar(solicitud: SolicitudAutorizacion): Promise<ResultadoAutorizacion> {
    try {
      return await SERVICIOS[env.SERVICIO_ARCA].autorizar(solicitud);
    } catch (error) {
      logger.warn({ err: error, puntoVenta: solicitud.puntoVenta, numero: solicitud.numero }, 'ARCA no autorizó un comprobante');
      if (error instanceof ArcaNoDisponible) throw error;
      throw new ArcaNoDisponible('ARCA no respondió la solicitud de autorización.', { cause: error });
    }
  },

  /**
   * Comprobante que ARCA tiene autorizado con una numeración, o `null` si no lo tiene. Si no obtiene la respuesta, por el
   * motivo que sea, registra el motivo y lanza `ArcaNoDisponible`.
   */
  async consultar(numeracion: NumeracionComprobante): Promise<ComprobanteRegistrado | null> {
    try {
      return await SERVICIOS[env.SERVICIO_ARCA].consultar(numeracion);
    } catch (error) {
      logger.warn(
        { err: error, puntoVenta: numeracion.puntoVenta, numero: numeracion.numero },
        'ARCA no respondió una consulta',
      );
      if (error instanceof ArcaNoDisponible) throw error;
      throw new ArcaNoDisponible('ARCA no respondió la consulta del comprobante.', { cause: error });
    }
  },
};
