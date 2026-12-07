import { logger } from '../../shared/logger';
import type { Correo, MensajeCorreo } from './correo';

/** Mensajes «enviados» por el servicio simulado, del más antiguo al más reciente. Se conservan los últimos 50. */
const bandeja: MensajeCorreo[] = [];
const MAXIMO_EN_BANDEJA = 50;

/**
 * Servicio de correo simulado: no se comunica con ningún servidor. Cada mensaje queda en el registro del backend, donde
 * se consulta durante el desarrollo, y en una bandeja en memoria que usan los tests.
 */
export const correoSimulado: Correo = {
  async enviar(mensaje: MensajeCorreo): Promise<void> {
    bandeja.push(mensaje);
    if (bandeja.length > MAXIMO_EN_BANDEJA) bandeja.shift();
    logger.info(`Correo simulado para ${mensaje.para} · ${mensaje.asunto}\n${mensaje.texto}`);
  },
};

/** Mensajes del servicio simulado. Lo usan los tests para leer los códigos enviados. */
export function correosSimulados(): readonly MensajeCorreo[] {
  return bandeja;
}

/** Vacía la bandeja del servicio simulado. */
export function vaciarCorreosSimulados(): void {
  bandeja.length = 0;
}
