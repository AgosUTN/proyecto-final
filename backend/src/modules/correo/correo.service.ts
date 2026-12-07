import { env } from '../../config/env';
import { ApiError } from '../../shared/http/api-error';
import { logger } from '../../shared/logger';
import type { Correo, MensajeCorreo } from './correo';
import { correoSimulado } from './correo-simulado';
import { correoSmtp } from './correo-smtp';
import { ERRORES } from './correo.errors';

/**
 * Implementaciones disponibles, por el valor de `SERVICIO_CORREO`. Para enviar por otro medio se agrega aquí su
 * implementación de `Correo` y se cambia la variable de entorno; los módulos que usan este servicio no cambian.
 */
const SERVICIOS: Record<typeof env.SERVICIO_CORREO, Correo> = {
  simulado: correoSimulado,
  smtp: correoSmtp,
};

/** Servicio de correo configurado. Lo usan los códigos de verificación y los avisos de la cuenta. */
export const correoService = {
  /** Envía el mensaje. Si el servicio falla, responde 503 `CORREO_NO_DISPONIBLE` y registra el motivo. */
  async enviar(mensaje: MensajeCorreo): Promise<void> {
    try {
      await SERVICIOS[env.SERVICIO_CORREO].enviar(mensaje);
    } catch (error) {
      logger.error({ err: error }, 'No se pudo enviar un correo electrónico');
      throw new ApiError(ERRORES.NO_DISPONIBLE);
    }
  },

  /** Envía un aviso que no condiciona la operación: si el servicio falla, solo se registra. */
  async avisar(mensaje: MensajeCorreo): Promise<void> {
    await this.enviar(mensaje).catch(() => undefined);
  },
};
