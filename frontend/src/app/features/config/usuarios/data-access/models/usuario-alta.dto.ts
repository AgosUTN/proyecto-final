import { components } from '@core/http/generated/api';

/** Datos del formulario de alta de un usuario, con la contraseña inicial (contrato: `UsuarioAlta`). */
export type UsuarioAltaDto = components['schemas']['UsuarioAlta'];

/** Datos del formulario de edición, sin la contraseña (contrato: `UsuarioEdicion`). */
export type UsuarioEdicionDto = components['schemas']['UsuarioEdicion'];

/** Nueva contraseña que define el administrador (contrato: `RestablecerContrasena`). */
export type RestablecerContrasenaDto = components['schemas']['RestablecerContrasena'];
