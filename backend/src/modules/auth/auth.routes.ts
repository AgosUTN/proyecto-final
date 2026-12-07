import { Router } from 'express';
import { MemoryStore, rateLimit } from 'express-rate-limit';
import { autenticar } from '../../shared/auth/autenticar';
import { ApiError, ERRORES_GENERALES, type DefinicionError } from '../../shared/http/api-error';
import { validar } from '../../shared/http/validar';
import { respuestaDatos } from '../../shared/openapi/esquemas';
import type { DocRuta } from '../../shared/openapi/tipos';
import { ERRORES as ERRORES_CORREO } from '../correo/correo.errors';
import { ERRORES as ERRORES_VERIFICACION } from '../verificacion/verificacion.errors';
import { controller } from './auth.controller';
import { claveAutenticadorDto, codigoEnviadoDto, inicioSesionDto, perfilDto, usuarioSesionDto } from './auth.dto';
import { ERRORES } from './auth.errors';
import {
  autenticadorActivacionSchema,
  autenticadorBajaSchema,
  autenticadorInicioSchema,
  cambioContrasenaSchema,
  codigoVerificacionSchema,
  loginSchema,
} from './auth.schemas';

const almacenes: MemoryStore[] = [];

/** Límite de 10 solicitudes fallidas por IP cada 15 minutos; las exitosas no cuentan (convenciones, sección 6.2). */
function limitePorIp(error: DefinicionError) {
  const store = new MemoryStore();
  almacenes.push(store);
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    handler: (_req, _res, next) => next(new ApiError(error)),
  });
}

/** Inicio de sesión: la contraseña y el segundo paso comparten el límite. */
const limiteDeIntentos = limitePorIp(ERRORES_GENERALES.DEMASIADOS_INTENTOS);
/** Operaciones sobre la propia cuenta: contraseñas y códigos incorrectos con una sesión iniciada. */
const limiteDeVerificacion = limitePorIp(ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION);

/** Olvida los intentos registrados. Lo usan los tests, que comparten la IP entre casos. */
export function reiniciarLimitesDeIntentos(): void {
  for (const almacen of almacenes) almacen.resetAll();
}

// Única excepción a requirePermission (convenciones, sección 6.2): el inicio y el cierre de sesión son públicos y el
// resto solo exige sesión, porque cada usuario opera sobre su propia cuenta. El módulo es público en MODULOS, por eso
// esas rutas aplican autenticar por su cuenta.
export const authRouter = Router();

authRouter.post('/login', limiteDeIntentos, validar({ body: loginSchema }), controller.iniciarSesion);
authRouter.post(
  '/login/verificar',
  limiteDeIntentos,
  validar({ body: codigoVerificacionSchema }),
  controller.verificarInicio,
);
authRouter.post('/login/enviar-codigo', limiteDeIntentos, controller.enviarCodigoDeInicio);
authRouter.post('/logout', controller.cerrarSesion);
authRouter.get('/me', autenticar, controller.sesionActual);
authRouter.get('/perfil', autenticar, controller.perfil);
authRouter.post('/contrasena/enviar-codigo', autenticar, limiteDeVerificacion, controller.enviarCodigoDeContrasena);
authRouter.post(
  '/contrasena',
  autenticar,
  limiteDeVerificacion,
  validar({ body: cambioContrasenaSchema }),
  controller.cambiarContrasena,
);
authRouter.post(
  '/autenticador/iniciar',
  autenticar,
  limiteDeVerificacion,
  validar({ body: autenticadorInicioSchema }),
  controller.iniciarAutenticador,
);
authRouter.post(
  '/autenticador/activar',
  autenticar,
  limiteDeVerificacion,
  validar({ body: autenticadorActivacionSchema }),
  controller.activarAutenticador,
);
authRouter.post('/autenticador/enviar-codigo', autenticar, limiteDeVerificacion, controller.enviarCodigoDeAutenticador);
authRouter.post(
  '/autenticador/desactivar',
  autenticar,
  limiteDeVerificacion,
  validar({ body: autenticadorBajaSchema }),
  controller.desactivarAutenticador,
);

const LIMITE = 'Admite 10 solicitudes fallidas por IP cada 15 minutos.';

export const authOpenApi: DocRuta[] = [
  {
    metodo: 'post',
    ruta: '/login',
    resumen: 'Iniciar sesión',
    descripcion:
      'Emite la cookie httpOnly `access_token` y actualiza el último acceso (RNS-USU-01). Si el usuario tiene activa ' +
      'la verificación en dos pasos, no emite la sesión: responde `segundoFactor` verdadero y emite la cookie ' +
      '`verificacion_pendiente`, válida por 5 minutos, para completar el inicio en `/login/verificar`. ' +
      LIMITE,
    publica: true,
    body: loginSchema,
    respuesta: {
      status: 200,
      descripcion: 'Sesión iniciada o a la espera del segundo paso.',
      esquema: respuestaDatos(inicioSesionDto),
    },
    errores: [ERRORES.CREDENCIALES_INVALIDAS, ERRORES_GENERALES.DEMASIADOS_INTENTOS],
  },
  {
    metodo: 'post',
    ruta: '/login/verificar',
    resumen: 'Completar el inicio de sesión con un código',
    descripcion:
      'Segundo paso del inicio de sesión: con la cookie `verificacion_pendiente` y un código de la aplicación de ' +
      'autenticador o del correo electrónico, emite la sesión y actualiza el último acceso. ' +
      LIMITE,
    publica: true,
    body: codigoVerificacionSchema,
    respuesta: { status: 200, descripcion: 'Sesión iniciada.', esquema: respuestaDatos(usuarioSesionDto) },
    errores: [
      ERRORES.VERIFICACION_VENCIDA,
      ERRORES_VERIFICACION.CODIGO_INVALIDO,
      ERRORES_GENERALES.DEMASIADOS_INTENTOS,
    ],
  },
  {
    metodo: 'post',
    ruta: '/login/enviar-codigo',
    resumen: 'Enviar por correo electrónico el código del inicio de sesión',
    descripcion:
      'Alternativa al código de la aplicación de autenticador, para quien no tiene el teléfono. Exige la cookie ' +
      '`verificacion_pendiente`. Entre dos envíos pasa, al menos, un minuto.',
    publica: true,
    respuesta: { status: 200, descripcion: 'Código enviado.', esquema: respuestaDatos(codigoEnviadoDto) },
    errores: [
      ERRORES.VERIFICACION_VENCIDA,
      ERRORES_VERIFICACION.ENVIO_RECIENTE,
      ERRORES_CORREO.NO_DISPONIBLE,
      ERRORES_GENERALES.DEMASIADOS_INTENTOS,
    ],
  },
  {
    metodo: 'post',
    ruta: '/logout',
    resumen: 'Cerrar sesión',
    descripcion: 'Borra la cookie de sesión.',
    publica: true,
    respuesta: { status: 204, descripcion: 'Sesión cerrada.' },
  },
  {
    metodo: 'get',
    ruta: '/me',
    resumen: 'Consultar la sesión actual',
    descripcion: 'Devuelve el usuario de la sesión con su rol y sus permisos.',
    respuesta: { status: 200, descripcion: 'Usuario de la sesión.', esquema: respuestaDatos(usuarioSesionDto) },
  },
  {
    metodo: 'get',
    ruta: '/perfil',
    resumen: 'Consultar la propia cuenta',
    descripcion: 'Datos de la cuenta del usuario de la sesión y estado de la verificación en dos pasos.',
    respuesta: { status: 200, descripcion: 'Cuenta del usuario.', esquema: respuestaDatos(perfilDto) },
  },
  {
    metodo: 'post',
    ruta: '/contrasena/enviar-codigo',
    resumen: 'Enviar el código para cambiar la propia contraseña',
    descripcion:
      'Envía al correo electrónico del usuario un código de 6 dígitos, válido por 10 minutos y de un solo uso. Entre ' +
      'dos envíos pasa, al menos, un minuto.',
    respuesta: { status: 200, descripcion: 'Código enviado.', esquema: respuestaDatos(codigoEnviadoDto) },
    errores: [
      ERRORES_VERIFICACION.ENVIO_RECIENTE,
      ERRORES_CORREO.NO_DISPONIBLE,
      ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION,
    ],
  },
  {
    metodo: 'post',
    ruta: '/contrasena',
    resumen: 'Cambiar la propia contraseña',
    descripcion:
      'Exige la contraseña actual, una nueva distinta (de 8 a 72 caracteres) y un código de verificación, del correo ' +
      'electrónico o de la aplicación de autenticador. Cierra las demás sesiones del usuario, renueva la cookie de ' +
      'la sesión en curso e informa el cambio por correo electrónico. ' +
      LIMITE,
    body: cambioContrasenaSchema,
    respuesta: { status: 200, descripcion: 'Contraseña modificada.', esquema: respuestaDatos(perfilDto) },
    errores: [
      ERRORES.CONTRASENA_ACTUAL_INVALIDA,
      ERRORES.CONTRASENA_SIN_CAMBIOS,
      ERRORES_VERIFICACION.CODIGO_INVALIDO,
      ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION,
    ],
  },
  {
    metodo: 'post',
    ruta: '/autenticador/iniciar',
    resumen: 'Iniciar la activación de la verificación en dos pasos',
    descripcion:
      'Con la contraseña, genera la clave de la aplicación de autenticador y la devuelve como código QR y como ' +
      'texto. No rige hasta confirmarla en `/autenticador/activar`; iniciarla otra vez reemplaza la clave anterior.',
    body: autenticadorInicioSchema,
    respuesta: { status: 200, descripcion: 'Clave generada.', esquema: respuestaDatos(claveAutenticadorDto) },
    errores: [
      ERRORES.CONTRASENA_ACTUAL_INVALIDA,
      ERRORES.AUTENTICADOR_YA_ACTIVO,
      ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION,
    ],
  },
  {
    metodo: 'post',
    ruta: '/autenticador/activar',
    resumen: 'Activar la verificación en dos pasos',
    descripcion:
      'Confirma la activación con un código de la aplicación de autenticador. Desde ese momento, el inicio de sesión ' +
      'exige un código después de la contraseña.',
    body: autenticadorActivacionSchema,
    respuesta: { status: 200, descripcion: 'Verificación activada.', esquema: respuestaDatos(perfilDto) },
    errores: [
      ERRORES.AUTENTICADOR_YA_ACTIVO,
      ERRORES.AUTENTICADOR_SIN_INICIAR,
      ERRORES_VERIFICACION.CODIGO_INVALIDO,
      ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION,
    ],
  },
  {
    metodo: 'post',
    ruta: '/autenticador/enviar-codigo',
    resumen: 'Enviar el código para desactivar la verificación en dos pasos',
    descripcion:
      'Alternativa al código de la aplicación de autenticador, para quien no tiene el teléfono. Entre dos envíos ' +
      'pasa, al menos, un minuto.',
    respuesta: { status: 200, descripcion: 'Código enviado.', esquema: respuestaDatos(codigoEnviadoDto) },
    errores: [
      ERRORES.AUTENTICADOR_NO_ACTIVO,
      ERRORES_VERIFICACION.ENVIO_RECIENTE,
      ERRORES_CORREO.NO_DISPONIBLE,
      ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION,
    ],
  },
  {
    metodo: 'post',
    ruta: '/autenticador/desactivar',
    resumen: 'Desactivar la verificación en dos pasos',
    descripcion:
      'Exige la contraseña y un código, de la aplicación de autenticador o del correo electrónico. Elimina la clave ' +
      'registrada.',
    body: autenticadorBajaSchema,
    respuesta: { status: 200, descripcion: 'Verificación desactivada.', esquema: respuestaDatos(perfilDto) },
    errores: [
      ERRORES.CONTRASENA_ACTUAL_INVALIDA,
      ERRORES.AUTENTICADOR_NO_ACTIVO,
      ERRORES_VERIFICACION.CODIGO_INVALIDO,
      ERRORES.DEMASIADOS_INTENTOS_DE_VERIFICACION,
    ],
  },
];
