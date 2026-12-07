import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { COSTO_BCRYPT, firmarDesafio, firmarSesion, verificarDesafio } from '../../shared/auth/sesion';
import { ApiError, ERRORES_GENERALES } from '../../shared/http/api-error';
import { correoService } from '../correo/correo.service';
import type { Usuario } from '../usuarios/usuario.entity';
import { usuariosService } from '../usuarios/usuarios.service';
import { PropositoCodigo } from '../verificacion/codigo-verificacion.entity';
import { ERRORES as ERRORES_VERIFICACION } from '../verificacion/verificacion.errors';
import { verificacionService } from '../verificacion/verificacion.service';
import { autenticador } from './auth.autenticador';
import { ERRORES } from './auth.errors';
import type {
  AutenticadorActivacionDto,
  AutenticadorBajaDto,
  AutenticadorInicioDto,
  CambioContrasenaDto,
  CodigoVerificacionDto,
  LoginDto,
} from './auth.schemas';

/**
 * Hash de referencia para comparar cuando el usuario no existe, está inactivo o no tiene contraseña: así la respuesta
 * tarda lo mismo en todos los casos y no revela qué dato falló.
 */
const HASH_DE_REFERENCIA = bcrypt.hashSync(randomUUID(), COSTO_BCRYPT);

/** Resultado del primer paso del inicio de sesión: la sesión o, con la verificación en dos pasos activa, el desafío. */
export type InicioDeSesion =
  | { usuario: Usuario; token: string; desafio?: undefined }
  | { usuario: Usuario; token?: undefined; desafio: string };

/** Usuario de la sesión con su contraseña y su clave del autenticador cargadas. */
async function cuentaDe(idUsuario: number): Promise<Usuario> {
  const usuario = await usuariosService.obtenerParaVerificacion(idUsuario);
  if (!usuario) throw new ApiError(ERRORES_GENERALES.SESION_INVALIDA);
  return usuario;
}

/** Usuario que ya ingresó su contraseña y debe el segundo paso, según la cookie del desafío. */
async function cuentaDelDesafio(desafio: unknown): Promise<Usuario> {
  const id = typeof desafio === 'string' ? verificarDesafio(desafio) : null;
  const usuario = id ? await usuariosService.obtenerParaVerificacion(id) : null;
  if (!usuario?.autenticadorActivoDesde) throw new ApiError(ERRORES.VERIFICACION_VENCIDA);
  return usuario;
}

async function exigirContrasena(usuario: Usuario, contrasena: string, campo: string): Promise<void> {
  const coincide = await bcrypt.compare(contrasena, usuario.hashContrasena ?? HASH_DE_REFERENCIA);
  if (!usuario.hashContrasena || !coincide) throw new ApiError(ERRORES.CONTRASENA_ACTUAL_INVALIDA, { campo });
}

/**
 * Exige un código válido: de la aplicación de autenticador, si el usuario la tiene activa, o del correo electrónico,
 * emitido para ese propósito. Cualquier falla recibe la misma respuesta (decisiones de implementación,
 * CODIGO_VERIFICACION). Un código de la aplicación aceptado no vuelve a aceptarse.
 */
async function exigirCodigo(usuario: Usuario, proposito: PropositoCodigo, dto: CodigoVerificacionDto): Promise<void> {
  if (dto.metodo === 'CORREO') {
    if (await verificacionService.verificar(usuario, proposito, dto.codigo)) return;
    throw new ApiError(ERRORES_VERIFICACION.CODIGO_INVALIDO, { campo: 'codigo' });
  }
  const clave =
    usuario.autenticadorActivoDesde && usuario.secretoAutenticador
      ? autenticador.descifrar(usuario.secretoAutenticador)
      : null;
  const paso = clave ? autenticador.pasoDe(clave, dto.codigo, usuario.autenticadorUltimoPaso) : null;
  if (paso === null) throw new ApiError(ERRORES_VERIFICACION.CODIGO_INVALIDO, { campo: 'codigo' });
  await usuariosService.registrarPasoAutenticador(usuario, paso);
}

/** Sesión nueva del usuario, con su último acceso registrado (RNS-USU-01). */
async function abrirSesion(usuario: Usuario): Promise<string> {
  await usuariosService.registrarAcceso(usuario);
  return firmarSesion(usuario.id, usuario.sesionesValidasDesde);
}

export const authService = {
  /**
   * Primer paso del inicio de sesión. Con la verificación en dos pasos activa no abre la sesión ni registra el acceso:
   * devuelve el desafío que habilita el segundo paso.
   */
  async iniciarSesion(dto: LoginDto): Promise<InicioDeSesion> {
    const usuario = await usuariosService.buscarParaInicioDeSesion(dto.nombreUsuario);
    const hash = usuario?.activo ? usuario.hashContrasena : null;
    const coincide = await bcrypt.compare(dto.contrasena, hash ?? HASH_DE_REFERENCIA);
    if (!usuario || !hash || !coincide) throw new ApiError(ERRORES.CREDENCIALES_INVALIDAS);

    if (usuario.autenticadorActivoDesde) return { usuario, desafio: firmarDesafio(usuario.id) };
    return { usuario, token: await abrirSesion(usuario) };
  },

  /** Segundo paso: con el desafío y un código de la aplicación o del correo electrónico, abre la sesión. */
  async verificarInicio(desafio: unknown, dto: CodigoVerificacionDto): Promise<{ usuario: Usuario; token: string }> {
    const usuario = await cuentaDelDesafio(desafio);
    await exigirCodigo(usuario, PropositoCodigo.INICIO_SESION, dto);
    return { usuario, token: await abrirSesion(usuario) };
  },

  /** Alternativa del segundo paso para quien no tiene el teléfono: envía un código al correo electrónico. */
  async enviarCodigoDeInicio(desafio: unknown): Promise<Usuario> {
    const usuario = await cuentaDelDesafio(desafio);
    await verificacionService.emitir(usuario, PropositoCodigo.INICIO_SESION);
    return usuario;
  },

  /** Envía el código que confirma el cambio de la propia contraseña. */
  async enviarCodigoDeContrasena(usuario: Usuario): Promise<void> {
    await verificacionService.emitir(usuario, PropositoCodigo.CAMBIO_CONTRASENA);
  },

  /**
   * Cambio de la propia contraseña (decisiones de implementación, USUARIO): exige la contraseña actual, una nueva
   * distinta y un código de verificación. Cierra las demás sesiones del usuario y devuelve el token que conserva la
   * sesión en curso. El cambio se informa por correo electrónico.
   */
  async cambiarContrasena(idUsuario: number, dto: CambioContrasenaDto): Promise<{ usuario: Usuario; token: string }> {
    const usuario = await cuentaDe(idUsuario);
    await exigirContrasena(usuario, dto.contrasenaActual, 'contrasenaActual');
    if (dto.contrasenaNueva === dto.contrasenaActual) {
      throw new ApiError(ERRORES.CONTRASENA_SIN_CAMBIOS, { campo: 'contrasenaNueva' });
    }
    await exigirCodigo(usuario, PropositoCodigo.CAMBIO_CONTRASENA, dto);

    const validasDesde = await usuariosService.cambiarContrasena(usuario, dto.contrasenaNueva);
    await correoService.avisar({
      para: usuario.email,
      asunto: 'Contraseña modificada',
      texto: [
        `La contraseña de la cuenta «${usuario.nombreUsuario}» fue modificada.`,
        '',
        'Las sesiones iniciadas en otros dispositivos se cerraron. Si el cambio no fue realizado por el titular de la ' +
          'cuenta, se recomienda dar aviso de inmediato a un administrador del sistema.',
      ].join('\n'),
    });
    return { usuario, token: firmarSesion(usuario.id, validasDesde) };
  },

  /**
   * Inicia la activación de la verificación en dos pasos: con la contraseña, genera la clave y la devuelve como código
   * QR y como texto. Queda sin efecto hasta confirmarla con un código de la aplicación; iniciarla otra vez la reemplaza.
   */
  async iniciarAutenticador(idUsuario: number, dto: AutenticadorInicioDto): Promise<{ qr: string; clave: string }> {
    const usuario = await cuentaDe(idUsuario);
    await exigirContrasena(usuario, dto.contrasena, 'contrasena');
    if (usuario.autenticadorActivoDesde) throw new ApiError(ERRORES.AUTENTICADOR_YA_ACTIVO);

    const clave = autenticador.nuevaClave();
    await usuariosService.guardarSecretoAutenticador(usuario, autenticador.cifrar(clave));
    return { qr: await autenticador.qr(usuario.nombreUsuario, clave), clave };
  },

  /** Confirma la activación con un código de la aplicación en la que se registró la clave. */
  async activarAutenticador(idUsuario: number, dto: AutenticadorActivacionDto): Promise<Usuario> {
    const usuario = await cuentaDe(idUsuario);
    if (usuario.autenticadorActivoDesde) throw new ApiError(ERRORES.AUTENTICADOR_YA_ACTIVO);
    const clave = usuario.secretoAutenticador ? autenticador.descifrar(usuario.secretoAutenticador) : null;
    if (!clave) throw new ApiError(ERRORES.AUTENTICADOR_SIN_INICIAR);

    const paso = autenticador.pasoDe(clave, dto.codigo);
    if (paso === null) throw new ApiError(ERRORES_VERIFICACION.CODIGO_INVALIDO, { campo: 'codigo' });
    await usuariosService.activarAutenticador(usuario, paso);
    return usuario;
  },

  /** Envía por correo electrónico el código para desactivar la verificación en dos pasos sin el teléfono. */
  async enviarCodigoDeAutenticador(usuario: Usuario): Promise<void> {
    if (!usuario.autenticadorActivoDesde) throw new ApiError(ERRORES.AUTENTICADOR_NO_ACTIVO);
    await verificacionService.emitir(usuario, PropositoCodigo.DESACTIVAR_AUTENTICADOR);
  },

  /** Desactiva la verificación en dos pasos con la contraseña y un código, y elimina la clave registrada. */
  async desactivarAutenticador(idUsuario: number, dto: AutenticadorBajaDto): Promise<Usuario> {
    const usuario = await cuentaDe(idUsuario);
    await exigirContrasena(usuario, dto.contrasena, 'contrasena');
    if (!usuario.autenticadorActivoDesde) throw new ApiError(ERRORES.AUTENTICADOR_NO_ACTIVO);
    await exigirCodigo(usuario, PropositoCodigo.DESACTIVAR_AUTENTICADOR, dto);
    await usuariosService.quitarAutenticador(usuario);
    return usuario;
  },
};
