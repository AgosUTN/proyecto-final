import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ObjetoAuditoria } from '../src/modules/auditoria/objeto-auditoria.entity';
import { reiniciarLimitesDeIntentos } from '../src/modules/auth/auth.routes';
import { correosSimulados, vaciarCorreosSimulados } from '../src/modules/correo/correo-simulado';
import { usarContextoDePrueba } from './apoyo/contexto';
import {
  activarAutenticador,
  codigoDeLaAplicacion,
  codigoDelCorreo,
  codigoDistintoDe,
  envejecerCodigos,
  ultimoCorreo,
  usuarioGuardado,
} from './apoyo/cuenta';
import { CONTRASENA_DE_PRUEBA, crearUsuario, iniciarSesion } from './apoyo/datos';

const NUEVA = 'Nueva.Clave.2026';
const CODIGO_INVALIDO = {
  status: 409,
  code: 'CODIGO_VERIFICACION_INVALIDO',
  mensaje: 'El código de verificación no es válido o está vencido.',
  campos: { codigo: 'CODIGO_VERIFICACION_INVALIDO' },
};

describe('Propia cuenta: perfil y cambio de contraseña (decisiones de implementación, USUARIO)', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    vaciarCorreosSimulados();
    reiniciarLimitesDeIntentos();
    await crearUsuario(contexto.orm, { permisos: ['panel:leer'] });
    cookie = await iniciarSesion(contexto.app);
  });

  const con = (sesion: string[]) => ({
    get: (ruta: string) => request(contexto.app).get(`/api/auth${ruta}`).set('Cookie', sesion),
    post: (ruta: string, body?: Record<string, unknown>) =>
      request(contexto.app).post(`/api/auth${ruta}`).set('Cookie', sesion).send(body),
  });
  const pedirCodigo = async () => {
    await con(cookie).post('/contrasena/enviar-codigo').expect(200);
    return codigoDelCorreo();
  };
  const cambiar = (body: Record<string, unknown>, sesion = cookie) => con(sesion).post('/contrasena', body);
  const cambio = (codigo: string, extra: Record<string, unknown> = {}) => ({
    contrasenaActual: CONTRASENA_DE_PRUEBA,
    contrasenaNueva: NUEVA,
    codigo,
    metodo: 'CORREO',
    ...extra,
  });
  const ingresar = (contrasena: string) =>
    request(contexto.app).post('/api/auth/login').send({ nombreUsuario: 'prueba', contrasena });

  describe('GET /api/auth/perfil', () => {
    it('devuelve los datos de la propia cuenta, sin exigir ningún permiso', async () => {
      const { body } = await con(cookie).get('/perfil').expect(200);
      expect(body).toEqual({
        datos: {
          id: expect.any(Number),
          nombreUsuario: 'prueba',
          email: 'prueba@prueba.test',
          rol: 'Rol de prueba',
          ultimoAcceso: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
          autenticadorActivo: false,
          autenticadorActivoDesde: null,
        },
      });
    });

    it('responde 401 SESION_INVALIDA sin sesión', async () => {
      const { body } = await request(contexto.app).get('/api/auth/perfil').expect(401);
      expect(body.code).toBe('SESION_INVALIDA');
    });
  });

  describe('POST /api/auth/contrasena/enviar-codigo', () => {
    it('envía el código al correo electrónico del usuario e informa el destino con la dirección oculta', async () => {
      const { body } = await con(cookie).post('/contrasena/enviar-codigo').expect(200);
      expect(body).toEqual({ datos: { destino: 'pr•••@prueba.test', minutosDeVigencia: 10 } });
      expect(ultimoCorreo().para).toBe('prueba@prueba.test');
      expect(codigoDelCorreo()).toMatch(/^\d{6}$/);
    });

    it('rechaza un segundo envío antes de un minuto', async () => {
      await pedirCodigo();
      const { body } = await con(cookie).post('/contrasena/enviar-codigo').expect(429);
      expect(body.code).toBe('CODIGO_ENVIO_RECIENTE');
      expect(correosSimulados()).toHaveLength(1);
    });

    it('responde 401 SESION_INVALIDA sin sesión', async () => {
      await request(contexto.app).post('/api/auth/contrasena/enviar-codigo').expect(401);
    });
  });

  describe('POST /api/auth/contrasena', () => {
    it('cambia la contraseña con la actual y el código del correo, y lo informa por correo electrónico', async () => {
      const codigo = await pedirCodigo();
      const { body } = await cambiar(cambio(codigo)).expect(200);
      expect(body.datos).toMatchObject({ nombreUsuario: 'prueba', autenticadorActivo: false });

      const guardado = await usuarioGuardado(contexto.orm);
      expect(await bcrypt.compare(NUEVA, guardado.hashContrasena ?? '')).toBe(true);
      expect(ultimoCorreo()).toMatchObject({ para: 'prueba@prueba.test', asunto: 'Contraseña modificada' });
      expect(ultimoCorreo().texto).not.toContain(NUEVA);

      expect((await ingresar(CONTRASENA_DE_PRUEBA)).status).toBe(401);
      expect((await ingresar(NUEVA)).status).toBe(200);
    });

    it('cierra las demás sesiones del usuario y conserva la que hizo el cambio', async () => {
      const otraSesion = await iniciarSesion(contexto.app);
      const codigo = await pedirCodigo();
      const respuesta = await cambiar(cambio(codigo)).expect(200);

      const renovada = respuesta.headers['set-cookie'] as unknown as string[];
      expect(renovada[0]).toMatch(/^access_token=/);
      await con(renovada).get('/me').expect(200);
      expect((await con(otraSesion).get('/me').expect(401)).body.code).toBe('SESION_INVALIDA');
      expect((await con(cookie).get('/me').expect(401)).body.code).toBe('SESION_INVALIDA');
    });

    it('rechaza una contraseña actual incorrecta sin consumir el código', async () => {
      const codigo = await pedirCodigo();
      const { body } = await cambiar(cambio(codigo, { contrasenaActual: 'Incorrecta.1' })).expect(409);
      expect(body).toMatchObject({
        code: 'CONTRASENA_ACTUAL_INVALIDA',
        campos: { contrasenaActual: 'CONTRASENA_ACTUAL_INVALIDA' },
      });
      await cambiar(cambio(codigo)).expect(200);
    });

    it('rechaza una contraseña nueva igual a la actual', async () => {
      const codigo = await pedirCodigo();
      const { body } = await cambiar(cambio(codigo, { contrasenaNueva: CONTRASENA_DE_PRUEBA })).expect(409);
      expect(body).toMatchObject({
        code: 'CONTRASENA_SIN_CAMBIOS',
        campos: { contrasenaNueva: 'CONTRASENA_SIN_CAMBIOS' },
      });
    });

    it('rechaza un código incorrecto, uno vencido y uno ya utilizado con la misma respuesta', async () => {
      const codigo = await pedirCodigo();
      expect((await cambiar(cambio(codigoDistintoDe(codigo))).expect(409)).body).toEqual(CODIGO_INVALIDO);

      await envejecerCodigos(contexto.orm, 11);
      expect((await cambiar(cambio(codigo)).expect(409)).body).toEqual(CODIGO_INVALIDO);
      expect((await ingresar(CONTRASENA_DE_PRUEBA)).status).toBe(200);

      const vigente = await pedirCodigo();
      const respuesta = await cambiar(cambio(vigente)).expect(200);
      const renovada = respuesta.headers['set-cookie'] as unknown as string[];
      const repetido = await cambiar(
        cambio(vigente, { contrasenaActual: NUEVA, contrasenaNueva: 'Otra.Clave.2026' }),
        renovada,
      ).expect(409);
      expect(repetido.body).toEqual(CODIGO_INVALIDO);
    });

    it('sin un código solicitado, ningún código sirve', async () => {
      expect((await cambiar(cambio('123456')).expect(409)).body).toEqual(CODIGO_INVALIDO);
    });

    it('sin la aplicación de autenticador activa, no acepta un código de la aplicación', async () => {
      const { body } = await cambiar(cambio('123456', { metodo: 'APLICACION' })).expect(409);
      expect(body).toEqual(CODIGO_INVALIDO);
    });

    it('con la aplicación de autenticador activa, acepta su código en lugar del correo', async () => {
      const clave = await activarAutenticador(contexto.app, cookie);
      await cambiar(cambio(codigoDeLaAplicacion(clave), { metodo: 'APLICACION' })).expect(200);
      expect(correosSimulados().map((correo) => correo.asunto)).toEqual(['Contraseña modificada']);
    });

    it('valida el body', async () => {
      const { body } = await cambiar({ contrasenaActual: CONTRASENA_DE_PRUEBA, contrasenaNueva: '123', codigo: '12a' })
        .expect(400);
      expect(body).toMatchObject({
        code: 'VALIDACION',
        campos: { contrasenaNueva: 'DEMASIADO_CORTO', codigo: 'FORMATO_INVALIDO', metodo: 'REQUERIDO' },
      });
    });

    it('queda auditado como modificación de la contraseña, sin sus valores', async () => {
      const codigo = await pedirCodigo();
      await cambiar(cambio(codigo)).expect(200);
      const cambios = await contexto.orm.em.fork().find(ObjetoAuditoria, { entidad: 'USUARIO' });
      expect(cambios.map((cambioAuditado) => cambioAuditado.motivoSistema)).toEqual(['MODIFICACION_hash_contrasena']);
    });

    it('responde 429 a partir de la solicitud fallida número 11 desde la misma IP', async () => {
      const fallar = () => cambiar(cambio('123456', { contrasenaActual: 'Incorrecta.1' }));
      for (let intento = 1; intento <= 10; intento++) expect((await fallar()).status).toBe(409);
      const { status, body } = await fallar();
      expect(status).toBe(429);
      expect(body.code).toBe('DEMASIADOS_INTENTOS_DE_VERIFICACION');
    });
  });
});
