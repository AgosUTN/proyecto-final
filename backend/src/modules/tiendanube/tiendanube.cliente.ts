import { env } from '../../config/env';
import { logger } from '../../shared/logger';
import { TiendanubeNoDisponible, TiendanubeRechazo, type TiendaOnline } from './tiendanube';
import { tiendanubeApi } from './tiendanube-api';
import { tiendanubeSimulado } from './tiendanube-simulado';

/** Implementaciones disponibles, por el valor de `SERVICIO_TIENDANUBE`. */
const SERVICIOS: Record<typeof env.SERVICIO_TIENDANUBE, TiendaOnline> = {
  simulado: tiendanubeSimulado,
  api: tiendanubeApi,
};

/**
 * Tienda online con el servicio configurado. Cada operación resuelve con la respuesta de Tiendanube; si la solicitud
 * se rechaza, registra el motivo y lanza `TiendanubeRechazo`, y si no obtiene respuesta, por el motivo que sea,
 * registra el motivo y lanza `TiendanubeNoDisponible`. La usa el servicio del módulo.
 */
export const tiendaOnline: TiendaOnline = new Proxy({} as TiendaOnline, {
  get(_destino, operacion: keyof TiendaOnline) {
    const implementacion = SERVICIOS[env.SERVICIO_TIENDANUBE];
    const funcion = implementacion[operacion] as (...argumentos: unknown[]) => unknown;
    if (operacion === 'direccionAutorizacion') return funcion.bind(implementacion);
    return async (...argumentos: unknown[]) => {
      try {
        return await funcion.apply(implementacion, argumentos);
      } catch (error) {
        if (error instanceof TiendanubeRechazo) {
          logger.warn({ operacion, status: error.status, detalle: error.detalle }, 'Tiendanube rechazó una solicitud');
          throw error;
        }
        logger.warn({ err: error, operacion }, 'Tiendanube no respondió una solicitud');
        if (error instanceof TiendanubeNoDisponible) throw error;
        throw new TiendanubeNoDisponible('Tiendanube no respondió la solicitud.', { cause: error });
      }
    };
  },
});
