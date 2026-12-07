import { env } from '../../config/env';
import type { ProcesadorPagos } from './procesador-pagos';
import { procesadorSimulado } from './procesador-simulado';

/**
 * Implementaciones disponibles, por el valor de `PROCESADOR_PAGOS`. Para cobrar con otro procesador (Mercado Pago) se
 * agrega aquí su implementación de `ProcesadorPagos` y se cambia la variable de entorno; los módulos que usan este
 * servicio no cambian.
 */
const PROCESADORES: Record<typeof env.PROCESADOR_PAGOS, ProcesadorPagos> = {
  simulado: procesadorSimulado,
};

/** Procesador de pagos configurado. Lo usan las ventas para cobrar y reintegrar con los medios que lo requieren. */
export const pagosService: ProcesadorPagos = PROCESADORES[env.PROCESADOR_PAGOS];
