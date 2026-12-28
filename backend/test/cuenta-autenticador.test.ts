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
  usuarioGuardado,
} from './apoyo/cuenta';
import { CONTRASENA_DE_PRUEBA, crearUsuario, iniciarSesion } from './apoyo/datos';

const CODIGO_INVALIDO = {
  status: 409,
  code: 'CODIGO_VERIFICACION_INVALIDO',
  mensaje: 'El código de verificación no es válido o está vencido.',
  campos: { codigo: 'CODIGO_VERIFICACION_INVALIDO' },
};

describe('Verificación en dos pasos (decisiones de implementación, USUARIO)', () => {
  const contexto = usarContextoDePrueba();
  let cookie: string[];

  beforeEach(async () => {
    vaciarCorreosSimulados();
    reiniciarLimitesDeIntentos();
    await crearUsuario(contexto.orm, { permisos: ['panel:leer'] });
    cookie = await iniciarSesion(contexto.app);
  });

  const post = (ruta: string, body?: Record<string, unknown>, sesion: string[] = cookie) =>
    request(contexto.app).post(`/api/auth${ruta}`).set('Cookie', sesion).send(body);
  const perfil = async (sesion: string[] = cookie) =>
    (await request(contexto.app).get('/api/auth/perfil').set('Cookie', sesion).expect(200)).body.datos;
  const ingresar = (contrasena = CONTRASENA_DE_PRUEBA) =>
    request(contexto.app).post('/api/auth/login').send({ nombreUsuario: 'prueba', contrasena });
  /** Primer paso del inicio de sesión de un usuario con la verificación activa: devuelve la cookie del desafío. */
  const desafiar = async () => {
    const respuesta = await ingresar().expect(200);
    expect(respuesta.body).toEqual({ datos: { usuario: null, segundoFactor: true } });
    return respuesta.headers['set-cookie'] as unknown as string[];
  };
  const verificar = (desafio: string[], codigo: string, metodo = 'APLICACION') =>
    request(contexto.app).post('/api/auth/login/verificar').set('Cookie', desafio).send({ codigo, metodo });

  describe('Activación', () => {
    it('con la contraseña, entrega la clave como código QR y como texto, y la guarda cifrada', async () => {
      const { body } = await post('/autenticador/iniciar', { contrasena: CONTRASENA_DE_PRUEBA }).expect(200);
      expect(body.datos.qr).toMatch(/^data:image\/png;base64,/);
      expect(body.datos.clave).toMatch(/^[A-Z2-7]{32}$/);

      const guardado = await usuarioGuardado(contexto.orm);
      expect(guardado.secretoAutenticador).toBeTruthy();
      expect(guardado.secretoAutenticador).not.toContain(body.datos.clave);
      expect(guardado.autenticadorActivoDesde ?? null).toBeNull();
    });

    it('no rige hasta confirmarla: el inicio de sesión sigue sin pedir un código', async () => {
      await post('/autenticador/iniciar', { contrasena: CONTRASENA_DE_PRUEBA }).expect(200);
      expect((await perfil()).autenticadorActivo).toBe(false);
      const { body } = await ingresar().expect(200);
      expect(body.datos.segundoFactor).toBe(false);
    });

    it('rechaza una contraseña incorrecta', async () => {
      const { body } = await post('/autenticador/iniciar', { contrasena: 'Incorrecta.1' }).expect(409);
      expect(body).toMatchObject({ code: 'CONTRASENA_ACTUAL_INVALIDA', campos: { contrasena: 'CONTRASENA_ACTUAL_INVALIDA' } });
    });

    it('se confirma con un código de la aplicación', async () => {
      const inicio = await post('/autenticador/iniciar', { contrasena: CONTRASENA_DE_PRUEBA }).expect(200);
      const clave = inicio.body.datos.clave as string;

      const errado = await post('/autenticador/activar', { codigo: codigoDistintoDe(codigoDeLaAplicacion(clave)) });
      expect(errado.status).toBe(409);
      expect(errado.body).toEqual(CODIGO_INVALIDO);
      expect((await perfil()).autenticadorActivo).toBe(false);

      const { body } = await post('/autenticador/activar', { codigo: codigoDeLaAplicacion(clave) }).expect(200);
      expect(body.datos).toMatchObject({
        autenticadorActivo: true,
        autenticadorActivoDesde: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      });
    });

    it('acepta el código del intervalo anterior, por la diferencia de hora con el teléfono, y no uno más antiguo', async () => {
      const inicio = await post('/autenticador/iniciar', { contrasena: CONTRASENA_DE_PRUEBA }).expect(200);
      const clave = inicio.body.datos.clave as string;
      await post('/autenticador/activar', { codigo: codigoDeLaAplicacion(clave, -3) }).expect(409);
      await post('/autenticador/activar', { codigo: codigoDeLaAplicacion(clave, -1) }).expect(200);
    });

    it('rechaza la confirmación sin haberla iniciado y la activación repetida', async () => {
      const sinIniciar = await post('/autenticador/activar', { codigo: '123456' }).expect(409);
      expect(sinIniciar.body.code).toBe('AUTENTICADOR_SIN_INICIAR');

      const clave = await activarAutenticador(contexto.app, cookie);
      const repetida = await post('/autenticador/iniciar', { contrasena: CONTRASENA_DE_PRUEBA }).expect(409);
      expect(repetida.body.code).toBe('AUTENTICADOR_YA_ACTIVO');
      const confirmada = await post('/autenticador/activar', { codigo: codigoDeLaAplicacion(clave) }).expect(409);
      expect(confirmada.body.code).toBe('AUTENTICADOR_YA_ACTIVO');
    });

    it('queda auditada sin el valor de la clave', async () => {
      const clave = await activarAutenticador(contexto.app, cookie);
      const cambios = await contexto.orm.em.fork().find(ObjetoAuditoria, { entidad: 'USUARIO' });
      const motivos = cambios.map((cambio) => cambio.motivoSistema);
      expect(motivos).toContain('MODIFICACION_secreto_autenticador');
      expect(motivos.some((motivo) => motivo.startsWith('MODIFICACION_autenticador_activo_desde_FROM_NULL_TO_'))).toBe(true);
      expect(motivos.join(' ')).not.toContain(clave);
      expect(motivos.join(' ')).not.toContain('autenticador_ultimo_paso');
    });
  });

  describe('Inicio de sesión en dos pasos', () => {
    let clave: string;

    beforeEach(async () => {
      clave = await activarAutenticador(contexto.app, cookie);
    });

    it('con la contraseña correcta no abre la sesión: emite el desafío y no registra el acceso', async () => {
      const antes = (await usuarioGuardado(contexto.orm)).ultimoAcceso;
      const desafio = await desafiar();

      expect(desafio).toHaveLength(1);
      expect(desafio[0]).toMatch(/^verificacion_pendiente=/);
      expect(desafio[0]).toContain('HttpOnly');
      expect(desafio[0]).toContain('SameSite=Strict');
      expect(desafio[0]).toContain('Path=/api/auth');
      expect(desafio[0]).toContain('Max-Age=300');
      expect((await usuarioGuardado(contexto.orm)).ultimoAcceso).toEqual(antes);
    });

    it('el desafío no sirve como sesión, ni la sesión como desafío', async () => {
      const desafio = await desafiar();
      const token = desafio[0].split(';')[0].split('=')[1];
      await request(contexto.app).get('/api/auth/me').set('Cookie', `access_token=${token}`).expect(401);

      const sesion = cookie[0].split(';')[0].split('=')[1];
      const respuesta = await request(contexto.app)
        .post('/api/auth/login/verificar')
        .set('Cookie', `verificacion_pendiente=${sesion}`)
        .send({ codigo: codigoDeLaAplicacion(clave), metodo: 'APLICACION' })
        .expect(401);
      expect(respuesta.body.code).toBe('VERIFICACION_VENCIDA');
    });

    it('con el código de la aplicación abre la sesión y registra el acceso (RNS-USU-01)', async () => {
      const antes = (await usuarioGuardado(contexto.orm)).ultimoAcceso?.getTime() ?? 0;
      const desafio = await desafiar();
      const respuesta = await verificar(desafio, codigoDeLaAplicacion(clave)).expect(200);

      expect(respuesta.body).toEqual({
        datos: { id: expect.any(Number), nombre: 'prueba', rol: 'Rol de prueba', permisos: ['panel:leer'] },
      });
      const cookies = respuesta.headers['set-cookie'] as unknown as string[];
      expect(cookies[0]).toMatch(/^access_token=/);
      expect(cookies[1]).toMatch(/^verificacion_pendiente=;/);
      await request(contexto.app).get('/api/auth/me').set('Cookie', [cookies[0]]).expect(200);
      expect((await usuarioGuardado(contexto.orm)).ultimoAcceso?.getTime()).toBeGreaterThanOrEqual(antes);
    });

    it('un código de la aplicación no se acepta dos veces', async () => {
      const codigo = codigoDeLaAplicacion(clave);
      await verificar(await desafiar(), codigo).expect(200);
      const repetido = await verificar(await desafiar(), codigo).expect(409);
      expect(repetido.body).toEqual(CODIGO_INVALIDO);
      await verificar(await desafiar(), codigoDeLaAplicacion(clave, 1)).expect(200);
    });

    it('rechaza un código incorrecto sin abrir la sesión', async () => {
      const respuesta = await verificar(await desafiar(), codigoDistintoDe(codigoDeLaAplicacion(clave))).expect(409);
      expect(respuesta.body).toEqual(CODIGO_INVALIDO);
      expect(respuesta.headers['set-cookie']).toBeUndefined();
    });

    it('sin el primer paso responde 401 VERIFICACION_VENCIDA', async () => {
      const sinDesafio = await request(contexto.app)
        .post('/api/auth/login/verificar')
        .send({ codigo: codigoDeLaAplicacion(clave), metodo: 'APLICACION' })
        .expect(401);
      expect(sinDesafio.body).toEqual({
        status: 401,
        code: 'VERIFICACION_VENCIDA',
        mensaje: 'El tiempo para completar la verificación en dos pasos venció. Debe iniciarse sesión nuevamente.',
      });
      const sinDesafioCorreo = await request(contexto.app).post('/api/auth/login/enviar-codigo').expect(401);
      expect(sinDesafioCorreo.body.code).toBe('VERIFICACION_VENCIDA');
    });

    it('como alternativa, envía un código al correo electrónico y abre la sesión con él', async () => {
      const desafio = await desafiar();
      const envio = await request(contexto.app).post('/api/auth/login/enviar-codigo').set('Cookie', desafio).expect(200);
      expect(envio.body).toEqual({ datos: { destino: 'pr•••@prueba.test', minutosDeVigencia: 10 } });
      expect(correosSimulados().at(-1)?.texto).toContain('iniciar sesión con la cuenta «prueba»');

      const codigo = codigoDelCorreo();
      expect((await verificar(desafio, codigoDistintoDe(codigo), 'CORREO').expect(409)).body).toEqual(CODIGO_INVALIDO);
      const respuesta = await verificar(desafio, codigo, 'CORREO').expect(200);
      expect(respuesta.body.datos.nombre).toBe('prueba');
    });

    it('la contraseña incorrecta recibe la respuesta de siempre, sin revelar que hay un segundo paso', async () => {
      const { body, headers } = await ingresar('Incorrecta.1').expect(401);
      expect(body.code).toBe('CREDENCIALES_INVALIDAS');
      expect(headers['set-cookie']).toBeUndefined();
    });

    it('valida el body del segundo paso', async () => {
      const { body } = await verificar(await desafiar(), '12', 'SMS').expect(400);
      expect(body).toMatchObject({
        code: 'VALIDACION',
        campos: { codigo: 'FORMATO_INVALIDO', metodo: 'VALOR_NO_PERMITIDO' },
      });
    });
  });

  describe('Desactivación por el propio usuario', () => {
    let clave: string;

    beforeEach(async () => {
      clave = await activarAutenticador(contexto.app, cookie);
    });

    const desactivar = (body: Record<string, unknown>) => post('/autenticador/desactivar', body);

    it('con la contraseña y un código de la aplicación, elimina la clave y el inicio de sesión vuelve a un paso', async () => {
      const { body } = await desactivar({
        contrasena: CONTRASENA_DE_PRUEBA,
        codigo: codigoDeLaAplicacion(clave),
        metodo: 'APLICACION',
      }).expect(200);
      expect(body.datos).toMatchObject({ autenticadorActivo: false, autenticadorActivoDesde: null });

      const guardado = await usuarioGuardado(contexto.orm);
      expect(guardado.secretoAutenticador ?? null).toBeNull();
      expect(guardado.autenticadorUltimoPaso ?? null).toBeNull();
      expect((await ingresar().expect(200)).body.datos.segundoFactor).toBe(false);
    });

    it('sin el teléfono, con un código enviado al correo electrónico', async () => {
      const envio = await post('/autenticador/enviar-codigo').expect(200);
      expect(envio.body.datos.destino).toBe('pr•••@prueba.test');
      expect(correosSimulados().at(-1)?.texto).toContain('desactivar la verificación en dos pasos');

      await desactivar({ contrasena: CONTRASENA_DE_PRUEBA, codigo: codigoDelCorreo(), metodo: 'CORREO' }).expect(200);
      expect((await perfil()).autenticadorActivo).toBe(false);
    });

    it('rechaza una contraseña incorrecta y un código incorrecto', async () => {
      const codigo = codigoDeLaAplicacion(clave);
      const sinContrasena = await desactivar({ contrasena: 'Incorrecta.1', codigo, metodo: 'APLICACION' }).expect(409);
      expect(sinContrasena.body.code).toBe('CONTRASENA_ACTUAL_INVALIDA');
      const sinCodigo = await desactivar({
        contrasena: CONTRASENA_DE_PRUEBA,
        codigo: codigoDistintoDe(codigo),
        metodo: 'APLICACION',
      }).expect(409);
      expect(sinCodigo.body).toEqual(CODIGO_INVALIDO);
      expect((await perfil()).autenticadorActivo).toBe(true);
    });

    it('sin la verificación activa responde AUTENTICADOR_NO_ACTIVO', async () => {
      await desactivar({ contrasena: CONTRASENA_DE_PRUEBA, codigo: codigoDeLaAplicacion(clave), metodo: 'APLICACION' })
        .expect(200);
      const repetida = await desactivar({ contrasena: CONTRASENA_DE_PRUEBA, codigo: '123456', metodo: 'CORREO' })
        .expect(409);
      expect(repetida.body.code).toBe('AUTENTICADOR_NO_ACTIVO');
      expect((await post('/autenticador/enviar-codigo').expect(409)).body.code).toBe('AUTENTICADOR_NO_ACTIVO');
    });
  });

  describe('Desactivación por un administrador: POST /api/usuarios/:id/desactivar-autenticador', () => {
    let administrador: string[];
    let id: number;

    beforeEach(async () => {
      await activarAutenticador(contexto.app, cookie);
      id = (await usuarioGuardado(contexto.orm)).id;
      await crearUsuario(contexto.orm, { nombreUsuario: 'administrador', permisos: ['usuarios:administrar'] });
      administrador = await iniciarSesion(contexto.app, 'administrador');
    });

    const desactivar = (sesion: string[]) =>
      request(contexto.app).post(`/api/usuarios/${id}/desactivar-autenticador`).set('Cookie', sesion);

    it('el listado informa quién tiene activa la verificación', async () => {
      const { body } = await request(contexto.app).get('/api/usuarios').set('Cookie', administrador).expect(200);
      const activos = Object.fromEntries(
        (body.datos as { nombreUsuario: string; autenticadorActivo: boolean }[]).map((fila) => [
          fila.nombreUsuario,
          fila.autenticadorActivo,
        ]),
      );
      expect(activos).toEqual({ administrador: false, prueba: true });
    });

    it('desactiva la verificación del usuario, que vuelve a iniciar sesión solo con su contraseña', async () => {
      const { body } = await desactivar(administrador).expect(200);
      expect(body.datos).toMatchObject({ id, nombreUsuario: 'prueba', autenticadorActivo: false });
      expect((await usuarioGuardado(contexto.orm)).secretoAutenticador ?? null).toBeNull();
      expect((await ingresar().expect(200)).body.datos.segundoFactor).toBe(false);
    });

    it('queda auditada con el administrador como autor', async () => {
      await desactivar(administrador).expect(200);
      const cambios = await contexto.orm.em
        .fork()
        .find(ObjetoAuditoria, { entidad: 'USUARIO', usuario: { nombreUsuario: 'administrador' } });
      const motivos = cambios.map((cambio) => cambio.motivoSistema);
      expect(motivos).toContain('MODIFICACION_secreto_autenticador');
      expect(motivos.some((motivo) => /^MODIFICACION_autenticador_activo_desde_FROM_.+_TO_NULL$/.test(motivo))).toBe(true);
    });

    it('responde 409 si el usuario no la tiene activa', async () => {
      await desactivar(administrador).expect(200);
      const { body } = await desactivar(administrador).expect(409);
      expect(body.code).toBe('USUARIO_AUTENTICADOR_NO_ACTIVO');
    });

    it('responde 403 SIN_PERMISO sin el permiso usuarios:administrar', async () => {
      const { body } = await desactivar(cookie).expect(403);
      expect(body.code).toBe('SIN_PERMISO');
    });
  });
});
