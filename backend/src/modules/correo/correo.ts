/** Mensaje de correo electrónico en texto plano. */
export interface MensajeCorreo {
  /** Dirección del destinatario. */
  para: string;
  asunto: string;
  texto: string;
}

/**
 * Servicio de correo saliente. Cada implementación envía por un medio distinto; quien envía un mensaje no sabe cuál
 * está configurado (convenciones, sección 7.9).
 */
export interface Correo {
  /** Envía el mensaje. Si el servicio no lo acepta, lanza un error. */
  enviar(mensaje: MensajeCorreo): Promise<void>;
}
