import { components } from '@core/http/generated/api';

/** Datos de la propia cuenta y estado de la verificación en dos pasos (contrato: `Perfil`). */
export type PerfilDto = components['schemas']['Perfil'];

/** Envío de un código por correo electrónico: destino con la dirección oculta (contrato: `CodigoEnviado`). */
export type CodigoEnviadoDto = components['schemas']['CodigoEnviado'];

/** Cambio de la propia contraseña (contrato: `CambioContrasena`). */
export type CambioContrasenaDto = components['schemas']['CambioContrasena'];

/** De dónde sale un código: la aplicación de autenticador o el correo electrónico. */
export type MetodoVerificacion = CambioContrasenaDto['metodo'];

/** Clave para registrar la cuenta en la aplicación de autenticador (contrato: `ClaveAutenticador`). */
export type ClaveAutenticadorDto = components['schemas']['ClaveAutenticador'];

/** Desactivación de la verificación en dos pasos (contrato: `AutenticadorBaja`). */
export type AutenticadorBajaDto = components['schemas']['AutenticadorBaja'];
