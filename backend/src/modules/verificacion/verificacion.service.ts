import { randomInt } from 'node:crypto';
import { LockMode } from '@mikro-orm/mysql';
import { huella, iguales } from '../../shared/cifrado';
import { em } from '../../shared/db/orm';
import { ApiError } from '../../shared/http/api-error';
import { correoService } from '../correo/correo.service';
import { Usuario } from '../usuarios/usuario.entity';
import { CodigoVerificacion, PropositoCodigo } from './codigo-verificacion.entity';
import { ERRORES } from './verificacion.errors';

/** Decisiones de implementación, CODIGO_VERIFICACION. */
export const DIGITOS_DEL_CODIGO = 6;
export const MINUTOS_DE_VIGENCIA = 10;
export const INTENTOS_MAXIMOS = 5;
export const SEGUNDOS_ENTRE_ENVIOS = 60;

const USO_DE_LA_CLAVE = 'codigo-verificacion';

/** Para qué se pidió el código, como figura en el correo. */
const OPERACION: Record<PropositoCodigo, string> = {
  [PropositoCodigo.CAMBIO_CONTRASENA]: 'cambiar la contraseña',
  [PropositoCodigo.INICIO_SESION]: 'iniciar sesión',
  [PropositoCodigo.DESACTIVAR_AUTENTICADOR]: 'desactivar la verificación en dos pasos',
};

/** El hash incluye al usuario y el propósito: un código no sirve para otra cuenta ni para otra operación. */
function hashDe(usuarioId: number, proposito: PropositoCodigo, codigo: string): string {
  return huella(`${usuarioId}:${proposito}:${codigo}`, USO_DE_LA_CLAVE);
}

function textoDelCorreo(usuario: Usuario, proposito: PropositoCodigo, codigo: string): string {
  return [
    `Código de verificación: ${codigo}`,
    '',
    `El código se solicitó para ${OPERACION[proposito]} con la cuenta «${usuario.nombreUsuario}». Vence a los ` +
      `${MINUTOS_DE_VIGENCIA} minutos y puede utilizarse una sola vez.`,
    '',
    'Si la solicitud no fue realizada por el titular de la cuenta, se recomienda cambiar la contraseña y dar aviso a ' +
      'un administrador del sistema.',
  ].join('\n');
}

/** Oculta la parte local de una dirección para mostrar a dónde se envió el código: `br•••@dominio.com`. */
export function enmascararCorreo(email: string): string {
  const arroba = email.lastIndexOf('@');
  if (arroba < 1) return '•••';
  return `${email.slice(0, Math.min(2, arroba))}•••${email.slice(arroba)}`;
}

/**
 * Códigos de verificación por correo electrónico. No tiene rutas: lo usan el inicio de sesión y el perfil (módulo
 * `auth`).
 */
export const verificacionService = {
  /**
   * Emite un código para el usuario y el propósito, y lo envía a su correo electrónico. Reemplaza al anterior del mismo
   * propósito. Entre dos envíos pasa, al menos, un minuto. Si el correo no puede enviarse, el código se descarta.
   */
  async emitir(usuario: Usuario, proposito: PropositoCodigo): Promise<void> {
    const codigo = randomInt(0, 10 ** DIGITOS_DEL_CODIGO)
      .toString()
      .padStart(DIGITOS_DEL_CODIGO, '0');

    await em().transactional(async () => {
      // El bloqueo del usuario ordena dos solicitudes simultáneas del mismo código
      await em().findOneOrFail(Usuario, usuario.id, { lockMode: LockMode.PESSIMISTIC_WRITE });
      const ahora = new Date();
      const anterior = await em().findOne(CodigoVerificacion, { usuario: usuario.id, proposito });
      if (anterior && ahora.getTime() - anterior.emitido.getTime() < SEGUNDOS_ENTRE_ENVIOS * 1000) {
        throw new ApiError(ERRORES.ENVIO_RECIENTE);
      }
      const datos = {
        hashCodigo: hashDe(usuario.id, proposito, codigo),
        emitido: ahora,
        vence: new Date(ahora.getTime() + MINUTOS_DE_VIGENCIA * 60_000),
        intentos: 0,
        usado: false,
      };
      if (anterior) em().assign(anterior, datos);
      else em().create(CodigoVerificacion, { usuario: em().getReference(Usuario, usuario.id), proposito, ...datos });
    });

    try {
      await correoService.enviar({
        para: usuario.email,
        asunto: 'Código de verificación',
        texto: textoDelCorreo(usuario, proposito, codigo),
      });
    } catch (error) {
      await em().nativeDelete(CodigoVerificacion, { usuario: usuario.id, proposito });
      throw error;
    }
  },

  /**
   * Comprueba el código y, si es correcto, lo deja utilizado. Un código incorrecto suma un intento. Devuelve `false`
   * para un código incorrecto, vencido, agotado, ya utilizado o inexistente, sin distinguir el motivo. Usa su propia
   * transacción para que el intento quede registrado: no se llama dentro de otra que pueda revertirse.
   */
  verificar(usuario: Usuario, proposito: PropositoCodigo, codigo: string): Promise<boolean> {
    return em().transactional(async () => {
      const registro = await em().findOne(
        CodigoVerificacion,
        { usuario: usuario.id, proposito },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      // Sin código vigente se calcula igual el hash, para que la respuesta tarde lo mismo
      const coincide = iguales(hashDe(usuario.id, proposito, codigo), registro?.hashCodigo ?? ''.padEnd(64, '0'));
      if (!registro || registro.usado || registro.vence <= new Date() || registro.intentos >= INTENTOS_MAXIMOS) {
        return false;
      }
      if (!coincide) {
        registro.intentos += 1;
        return false;
      }
      registro.usado = true;
      return true;
    });
  },
};
