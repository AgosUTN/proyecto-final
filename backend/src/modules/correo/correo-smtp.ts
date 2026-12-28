import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import type { Correo, MensajeCorreo } from './correo';

/** Puerto del envío con TLS desde el inicio de la conexión; en los demás, la conexión se cifra con STARTTLS. */
const PUERTO_TLS = 465;

let transporte: Transporter | null = null;

/** Conexión con el servidor de correo, creada con el primer envío. */
function obtenerTransporte(): Transporter {
  transporte ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === PUERTO_TLS,
    auth: env.SMTP_USUARIO ? { user: env.SMTP_USUARIO, pass: env.SMTP_CONTRASENA ?? '' } : undefined,
  });
  return transporte;
}

/** Envío por un servidor SMTP, con los datos de `SMTP_*` y `CORREO_REMITENTE`. */
export const correoSmtp: Correo = {
  async enviar(mensaje: MensajeCorreo): Promise<void> {
    await obtenerTransporte().sendMail({
      from: env.CORREO_REMITENTE,
      to: mensaje.para,
      subject: mensaje.asunto,
      text: mensaje.texto,
    });
  },
};
